import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { getAuditContext } from '../../common/security/audit-context.js';
import type {
  AiAssignmentActor,
  CreateAiAssignmentDto,
  ReorderAiAssignmentsDto,
  UpdateAiAssignmentDto,
} from './ai-assignments.types.js';

const definitionSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  provider: true,
  model: true,
  enabled: true,
  source: true,
} as const;

const accountSelect = {
  id: true,
  username: true,
  fullName: true,
  email: true,
  phone: true,
  status: true,
  branch: { select: { id: true, name: true } },
} as const;

const assignableStatuses = new Set(['PROBATION', 'OFFICIAL', 'WORKING']);

@Injectable()
export class AiAssignmentService {
  constructor(private readonly db: DatabaseService) {}

  async list(actorOrAccountId: AiAssignmentActor | string, requestedAccountId?: string) {
    const actor = typeof actorOrAccountId === 'string' ? undefined : actorOrAccountId;
    const accountId = typeof actorOrAccountId === 'string' ? actorOrAccountId : requestedAccountId;
    if (!accountId) throw new BadRequestException('Account id is required');
    await this.assertAccount(accountId, actor?.workspaceId);
    return this.db.aiAccountAssignment.findMany({
      where: { accountUserId: accountId, ...this.workspaceAssignmentWhere(actor?.workspaceId) },
      orderBy: { priority: 'asc' },
      include: { definition: { select: definitionSelect }, accountUser: { select: accountSelect } },
    });
  }

  async listActiveDefinitions(actorOrAccountId: AiAssignmentActor | string) {
    const actor = typeof actorOrAccountId === 'string' ? undefined : actorOrAccountId;
    const accountId =
      typeof actorOrAccountId === 'string' ? actorOrAccountId : actorOrAccountId.userId;
    await this.assertAccount(accountId, actor?.workspaceId);
    return this.db.aiAccountAssignment.findMany({
      where: {
        accountUserId: accountId,
        enabled: true,
        definition: { enabled: true, ...this.definitionWorkspaceWhere(actor?.workspaceId) },
      },
      orderBy: { priority: 'asc' },
      select: { id: true, priority: true, definition: true },
    });
  }

  async searchAccounts(query: string, actor?: AiAssignmentActor) {
    const normalized = query.trim();
    if (normalized.length < 2)
      throw new BadRequestException('Account search requires at least 2 characters');
    return this.db.user.findMany({
      where: {
        username: { not: 'superadmin' },
        ...this.membershipWorkspaceWhere(actor?.workspaceId),
        OR: [
          { username: { contains: normalized, mode: 'insensitive' } },
          { fullName: { contains: normalized, mode: 'insensitive' } },
          { email: { contains: normalized, mode: 'insensitive' } },
          { phone: { contains: normalized, mode: 'insensitive' } },
        ],
      },
      select: accountSelect,
      orderBy: { fullName: 'asc' },
      take: 20,
    });
  }

  async create(actor: AiAssignmentActor, dto: CreateAiAssignmentDto) {
    const account = await this.assertAccount(dto.accountId, actor.workspaceId);
    const definitionDelegate = this.db.aiDefinition as any;
    const definition =
      typeof definitionDelegate.findFirst === 'function'
        ? await definitionDelegate.findFirst({
            where: { id: dto.definitionId, ...this.definitionWorkspaceWhere(actor.workspaceId) },
            select: { id: true, enabled: true },
          })
        : await definitionDelegate.findUnique({
            where: { id: dto.definitionId },
            select: { id: true, enabled: true },
          });
    if (!definition) throw new NotFoundException('AI definition not found');
    if (!definition.enabled)
      throw new BadRequestException('Cannot assign a disabled AI definition');
    const existing = await this.db.aiAccountAssignment.findUnique({
      where: {
        accountUserId_definitionId: { accountUserId: account.id, definitionId: definition.id },
      },
    });
    if (existing) throw new ConflictException('AI definition is already assigned to this account');
    const last = await this.db.aiAccountAssignment.findFirst({
      where: { accountUserId: account.id, ...this.workspaceAssignmentWhere(actor.workspaceId) },
      orderBy: { priority: 'desc' },
      select: { priority: true },
    });
    const item = await this.db.aiAccountAssignment.create({
      data: {
        accountUserId: account.id,
        definitionId: definition.id,
        priority: (last?.priority ?? 0) + 1,
        enabled: dto.enabled ?? true,
        assignedBy: actor.userId,
      },
      include: { definition: { select: definitionSelect }, accountUser: { select: accountSelect } },
    });
    await this.audit(actor, 'AI_ASSIGNMENT_CREATED', item.id, {
      accountId: account.id,
      definitionId: definition.id,
      priority: item.priority,
    });
    return item;
  }

  async update(actor: AiAssignmentActor, id: string, dto: UpdateAiAssignmentDto) {
    const existing = await this.db.aiAccountAssignment.findFirst({
      where: { id, ...this.workspaceAssignmentWhere(actor.workspaceId) },
      include: { definition: { select: { enabled: true } } },
    });
    if (!existing) throw new NotFoundException('AI assignment not found');
    if (dto.enabled && !existing.definition.enabled)
      throw new BadRequestException('Cannot enable an assignment for a disabled definition');
    const item = await this.db.aiAccountAssignment.update({
      where: { id },
      data: { ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}) },
      include: { definition: { select: definitionSelect }, accountUser: { select: accountSelect } },
    });
    await this.audit(actor, 'AI_ASSIGNMENT_UPDATED', id, {
      accountId: item.accountUserId,
      definitionId: item.definitionId,
      enabled: item.enabled,
    });
    return item;
  }

  async remove(actor: AiAssignmentActor, id: string) {
    const existing = await this.db.aiAccountAssignment.findFirst({
      where: { id, ...this.workspaceAssignmentWhere(actor.workspaceId) },
    });
    if (!existing) throw new NotFoundException('AI assignment not found');
    await (this.db as any).$transaction(async (tx: any) => {
      await tx.aiAccountAssignment.delete({ where: { id } });
      await this.normalizePriorities(tx, existing.accountUserId, actor.workspaceId);
    });
    await this.audit(actor, 'AI_ASSIGNMENT_DELETED', id, {
      accountId: existing.accountUserId,
      definitionId: existing.definitionId,
    });
    return { success: true };
  }

  async reorder(actor: AiAssignmentActor, dto: ReorderAiAssignmentsDto) {
    await this.assertAccount(dto.accountId, actor.workspaceId);
    const assignments = await this.db.aiAccountAssignment.findMany({
      where: { accountUserId: dto.accountId, ...this.workspaceAssignmentWhere(actor.workspaceId) },
      select: { id: true },
    });
    const currentIds = new Set(assignments.map((item) => item.id));
    const requestedIds = dto.orderedAssignmentIds;
    if (
      requestedIds.length !== currentIds.size ||
      new Set(requestedIds).size !== requestedIds.length ||
      requestedIds.some((id) => !currentIds.has(id))
    ) {
      throw new BadRequestException(
        'orderedAssignmentIds must contain every assignment for the account exactly once',
      );
    }
    await (this.db as any).$transaction(async (tx: any) => {
      for (const [index, id] of requestedIds.entries()) {
        await tx.aiAccountAssignment.update({ where: { id }, data: { priority: index + 1 } });
      }
    });
    await this.audit(actor, 'AI_ASSIGNMENTS_REORDERED', dto.accountId, {
      assignmentIds: requestedIds,
    });
    return this.list(actor, dto.accountId);
  }

  private async assertAccount(id: string, workspaceId?: string | null) {
    const account = await this.db.user.findUnique({
      where: { id },
      select: {
        ...accountSelect,
        workspaceMemberships: workspaceId
          ? { where: { workspaceId, status: 'ACTIVE' }, select: { workspaceId: true } }
          : undefined,
      },
    });
    if (!account) throw new NotFoundException('Account not found');
    if (workspaceId && (!account.workspaceMemberships || account.workspaceMemberships.length === 0))
      throw new NotFoundException('Account is not a member of this workspace');
    if (account.username === 'superadmin')
      throw new BadRequestException('The root system account cannot receive AI assignments');
    if (!assignableStatuses.has(String(account.status)))
      throw new BadRequestException('Inactive accounts cannot receive AI assignments');
    return account;
  }

  private async normalizePriorities(tx: any, accountId: string, workspaceId?: string | null) {
    const items = await tx.aiAccountAssignment.findMany({
      where: { accountUserId: accountId, ...this.workspaceAssignmentWhere(workspaceId) },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    for (const [index, item] of items.entries())
      await tx.aiAccountAssignment.update({
        where: { id: item.id },
        data: { priority: index + 1 },
      });
  }

  private audit(
    actor: AiAssignmentActor,
    action: string,
    targetId: string,
    details: Record<string, unknown>,
  ) {
    return this.db.activityLog.create({
      data: {
        ...getAuditContext(actor),
        action,
        target: 'ai_assignment',
        targetId,
        details: details as any,
      },
    });
  }

  private definitionWorkspaceWhere(workspaceId?: string | null) {
    return workspaceId ? { workspaceId } : {};
  }

  private workspaceAssignmentWhere(workspaceId?: string | null) {
    return workspaceId ? { definition: { workspaceId } } : {};
  }

  private membershipWorkspaceWhere(workspaceId?: string | null) {
    return workspaceId ? { workspaceMemberships: { some: { workspaceId, status: 'ACTIVE' } } } : {};
  }
}
