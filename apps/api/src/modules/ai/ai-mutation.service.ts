import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { AiActor, AiToolResult } from './ai-tools.types.js';

type MutationInput = {
  conflictId?: string;
  idempotencyKey?: string;
  confirmation?: string;
  executionId?: string;
};

const timestamp = () => new Date().toISOString();

@Injectable()
export class AiMutationService {
  constructor(private readonly db: DatabaseService) {}

  async resolveSyncConflict(input: MutationInput, actor: AiActor): Promise<AiToolResult> {
    const conflictId = this.required(input.conflictId, 'conflictId');
    const key = this.required(input.idempotencyKey, 'idempotencyKey');
    const existing = await this.findExecution(actor.userId, key, actor.workspaceId);
    const conflict = await (this.db as any).externalSyncConflict.findFirst({
      where: { id: conflictId, workspaceId: actor.workspaceId },
    });
    if (!conflict) throw new NotFoundException('Sync conflict not found');

    if (input.confirmation !== 'CONFIRM') {
      if (existing && existing.targetId !== conflictId)
        throw new ConflictException('Idempotency key is already bound to another conflict');
      if (existing?.status === 'COMPLETED') return this.completed(existing);
      if (!existing) {
        await (this.db as any).aiMutationExecution.create({
          data: {
            userId: actor.userId,
            workspaceId: actor.workspaceId ?? null,
            toolName: 'resolve_sync_conflict',
            idempotencyKey: key,
            targetId: conflictId,
            status: 'PREVIEWED',
            input: input as any,
            previewSnapshot: conflict as any,
            actorRole: actor.role,
          },
        });
      }
      return this.output(
        'preview',
        conflictId,
        'Conflict is ready for explicit confirmation.',
        conflict,
      );
    }

    if (!existing || existing.targetId !== conflictId || existing.status !== 'PREVIEWED') {
      throw new BadRequestException('A matching preview must be created before confirmation');
    }
    if (existing.actorRole !== actor.role)
      throw new ConflictException('The confirming actor role differs from the preview actor');
    if (existing.input?.confirmation === 'CONFIRM') return this.completed(existing);

    const updated = await (this.db as any).$transaction(async (tx: any) => {
      const current = await tx.externalSyncConflict.findFirst({
        where: { id: conflictId, workspaceId: actor.workspaceId },
      });
      if (!current) throw new NotFoundException('Sync conflict not found');
      if (current.status !== 'OPEN')
        throw new ConflictException(`Conflict is already ${current.status}`);
      const next = await tx.externalSyncConflict.update({
        where: { id: conflictId },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
      });
      return tx.aiMutationExecution.update({
        where: { id: existing.id },
        data: { status: 'COMPLETED', input: input as any, output: next as any },
      });
    });
    return this.completed(updated);
  }

  async rollback(input: MutationInput, actor: AiActor): Promise<AiToolResult> {
    const executionId = this.required(input.executionId, 'executionId');
    const execution = await (this.db as any).aiMutationExecution.findFirst({
      where: {
        id: executionId,
        userId: actor.userId,
        toolName: 'resolve_sync_conflict',
        ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
      },
    });
    if (!execution) throw new NotFoundException('Mutation execution not found');
    if (execution.status === 'ROLLED_BACK')
      return this.output(
        'rolled_back',
        execution.targetId,
        'Mutation was already rolled back.',
        execution.previewSnapshot,
      );
    if (execution.status !== 'COMPLETED')
      throw new BadRequestException('Only completed mutations can be rolled back');
    const restored = await (this.db as any).$transaction(async (tx: any) => {
      const snapshot = execution.previewSnapshot as Record<string, unknown>;
      const claimed = await tx.aiMutationExecution.updateMany({
        where: { id: execution.id, status: 'COMPLETED' },
        data: { status: 'ROLLED_BACK', output: snapshot as any },
      });
      if (claimed.count !== 1)
        throw new ConflictException('Mutation rollback is already in progress or completed');
      const conflict = await tx.externalSyncConflict.findFirst({
        where: { id: execution.targetId, workspaceId: actor.workspaceId },
      });
      if (!conflict) throw new NotFoundException('Sync conflict not found');
      await tx.externalSyncConflict.update({
        where: { id: conflict.id },
        data: {
          status: snapshot.status,
          resolvedAt: snapshot.resolvedAt ? new Date(String(snapshot.resolvedAt)) : null,
        },
      });
      return { ...execution, status: 'ROLLED_BACK', targetId: execution.targetId };
    });
    return this.output(
      'rolled_back',
      restored.targetId,
      'Mutation rolled back.',
      execution.previewSnapshot,
    );
  }

  private async findExecution(userId: string, idempotencyKey: string, workspaceId?: string | null) {
    if (!workspaceId) {
      return (this.db as any).aiMutationExecution.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
      });
    }
    return (this.db as any).aiMutationExecution.findFirst({
      where: { userId, idempotencyKey, workspaceId },
    });
  }

  private required(value: string | undefined, name: string) {
    if (!value?.trim()) throw new BadRequestException(`${name} is required`);
    return value.trim();
  }

  private completed(execution: any): AiToolResult {
    return this.output(
      execution.status === 'ROLLED_BACK' ? 'rolled_back' : 'ok',
      execution.targetId,
      'Mutation already completed for this idempotency key.',
      execution.output ?? execution.previewSnapshot,
    );
  }

  private output(
    status: string,
    targetId: string,
    summary: string,
    finding: unknown,
  ): AiToolResult {
    return {
      status: status as any,
      summary,
      findings: [{ targetId, value: finding }],
      evidence: [{ source: 'AiMutationService', ref: targetId, timestamp: timestamp() }],
      recommendedActions: [],
    };
  }
}
