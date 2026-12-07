import { vi } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AiMutationService } from './ai-mutation.service';

const actor = {
  userId: 'user-1',
  role: 'ADMIN',
  workspaceId: 'workspace-a',
  permissions: ['settings.app.update'],
} as any;

function buildDb() {
  const conflict = {
    id: 'conflict-1',
    status: 'OPEN',
    resolvedAt: null,
    reason: 'MAPPING_MISSING',
  };
  const execution = {
    id: 'execution-1',
    userId: actor.userId,
    targetId: conflict.id,
    status: 'PREVIEWED',
    actorRole: actor.role,
    input: { conflictId: conflict.id },
    previewSnapshot: conflict,
  };
  const db: any = {
    externalSyncConflict: { findFirst: vi.fn().mockResolvedValue(conflict) },
    aiMutationExecution: {
      findUnique: vi.fn(),
      create: vi.fn().mockResolvedValue(execution),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn(),
    },
    $transaction: vi.fn(async (callback: any) =>
      callback({
        externalSyncConflict: {
          findFirst: vi.fn().mockResolvedValue(conflict),
          update: vi.fn().mockResolvedValue({ ...conflict, status: 'RESOLVED' }),
        },
        aiMutationExecution: {
          update: vi.fn().mockResolvedValue({
            ...execution,
            status: 'COMPLETED',
            targetId: conflict.id,
            output: { status: 'RESOLVED' },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      }),
    ),
  };
  return { db, conflict, execution };
}

describe('AiMutationService', () => {
  it('previews without changing the conflict', async () => {
    const { db } = buildDb();
    const output = await new AiMutationService(db).resolveSyncConflict(
      { conflictId: 'conflict-1', idempotencyKey: 'key-1' },
      actor,
    );
    expect(output.status).toBe('preview');
    expect(db.externalSyncConflict.findFirst).toHaveBeenCalledWith({
      where: { id: 'conflict-1', workspaceId: 'workspace-a' },
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('requires a preview before confirmation', async () => {
    const { db } = buildDb();
    await expect(
      new AiMutationService(db).resolveSyncConflict(
        { conflictId: 'conflict-1', idempotencyKey: 'key-1', confirmation: 'CONFIRM' },
        actor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not reuse an idempotency key for another conflict', async () => {
    const { db } = buildDb();
    db.aiMutationExecution.findFirst.mockResolvedValue({
      targetId: 'another-conflict',
      status: 'PREVIEWED',
    });
    await expect(
      new AiMutationService(db).resolveSyncConflict(
        { conflictId: 'conflict-1', idempotencyKey: 'key-1' },
        actor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rolls back from the stored snapshot', async () => {
    const { db, execution } = buildDb();
    db.aiMutationExecution.findFirst.mockResolvedValue({
      ...execution,
      status: 'COMPLETED',
      output: { status: 'RESOLVED' },
    });
    const output = await new AiMutationService(db).rollback({ executionId: execution.id }, actor);
    expect(output.status).toBe('rolled_back');
    expect(db.$transaction).toHaveBeenCalled();
  });

  it('rejects confirmation when the actor role changed after preview', async () => {
    const { db } = buildDb();
    db.aiMutationExecution.findFirst.mockResolvedValue({
      id: 'execution-1',
      targetId: 'conflict-1',
      status: 'PREVIEWED',
      actorRole: 'STAFF',
    });
    await expect(
      new AiMutationService(db).resolveSyncConflict(
        { conflictId: 'conflict-1', idempotencyKey: 'key-1', confirmation: 'CONFIRM' },
        actor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
