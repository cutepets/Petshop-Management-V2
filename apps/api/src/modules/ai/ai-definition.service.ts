import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../../database/database.service.js';
import { getAuditContext } from '../../common/security/audit-context.js';
import type { AiToolDefinition } from '@petshop/shared';
import { AiToolRegistryService } from './ai-tool-registry.service.js';
import { DEFAULT_AI_DEFINITIONS, type DefaultAiDefinition } from './ai-default-definitions.js';
import type {
  AiDefinitionActor,
  CreateAiDefinitionDto,
  UpdateAiDefinitionDto,
} from './ai-definitions.types.js';

const DEFAULT_LIMITS = {
  maxInputChars: 12000,
  maxOutputTokens: 4096,
  timeoutMs: 30000,
  requestsPerMinute: 30,
  dailyTokenLimit: 100000,
  maxToolCalls: 10,
  maxConversationMessages: 50,
};

const DEFINITION_FIELDS = [
  'id',
  'workspaceId',
  'key',
  'name',
  'description',
  'systemPrompt',
  'provider',
  'model',
  'enabled',
  'source',
  'factoryVersion',
  'currentRevision',
  'maxInputChars',
  'maxOutputTokens',
  'timeoutMs',
  'requestsPerMinute',
  'dailyTokenLimit',
  'maxToolCalls',
  'maxConversationMessages',
  'allowedToolNames',
  'createdBy',
  'updatedBy',
  'createdAt',
  'updatedAt',
] as const;

@Injectable()
export class AiDefinitionService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly tools: AiToolRegistryService,
  ) {}

  async onModuleInit() {
    await this.seedDefaults();
  }

  async list(actor: AiDefinitionActor) {
    const workspaceId = this.requireWorkspaceId(actor);
    const items = await this.db.aiDefinition.findMany({
      where: { workspaceId },
      orderBy: [{ source: 'asc' }, { name: 'asc' }],
    });
    return items.map((item) => this.present(item));
  }

  async get(actor: AiDefinitionActor, id: string) {
    const workspaceId = this.requireWorkspaceId(actor);
    const item = await this.db.aiDefinition.findFirst({ where: { id, workspaceId } });
    if (!item) throw new NotFoundException('AI definition not found');
    return this.present(item);
  }

  async revisions(actor: AiDefinitionActor, id: string) {
    await this.get(actor, id);
    return this.db.aiDefinitionRevision.findMany({
      where: { definitionId: id },
      orderBy: { revision: 'desc' },
    });
  }

  async create(actor: AiDefinitionActor, dto: CreateAiDefinitionDto) {
    const workspaceId = this.requireWorkspaceId(actor);
    const data = this.normalizeCreate(dto);
    await this.validateTools(data.allowedToolNames);
    const key = data.key ?? `custom.${this.slugify(data.name)}.${randomUUID().slice(0, 8)}`;
    const existing = await this.db.aiDefinition.findUnique({
      where: { workspaceId_key: { workspaceId, key } },
    });
    if (existing) throw new ConflictException('AI definition key already exists');

    const created = await (this.db as any).$transaction(async (tx: any) => {
      const item = await tx.aiDefinition.create({
        data: {
          ...data,
          workspaceId,
          key,
          source: 'CUSTOM',
          factoryVersion: 0,
          currentRevision: 1,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        },
      });
      await tx.aiDefinitionRevision.create({
        data: this.revisionData(item, actor.userId, 'CREATE'),
      });
      return item;
    });
    await this.audit(actor, 'AI_DEFINITION_CREATED', created.id, {
      key: created.key,
      source: created.source,
    });
    return this.present(created);
  }

  async update(actor: AiDefinitionActor, id: string, dto: UpdateAiDefinitionDto) {
    const workspaceId = this.requireWorkspaceId(actor);
    const existing = await this.db.aiDefinition.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('AI definition not found');
    const data = this.normalizeUpdate(dto);
    if (Array.isArray(data.allowedToolNames))
      await this.validateTools(data.allowedToolNames as string[]);
    const revision = existing.currentRevision + 1;
    const updated = await (this.db as any).$transaction(async (tx: any) => {
      const item = await tx.aiDefinition.update({
        where: { id },
        data: { ...data, currentRevision: revision, updatedBy: actor.userId },
      });
      await tx.aiDefinitionRevision.create({
        data: this.revisionData(item, actor.userId, 'UPDATE'),
      });
      return item;
    });
    await this.audit(actor, 'AI_DEFINITION_UPDATED', id, { key: updated.key, revision });
    return this.present(updated);
  }

  async remove(actor: AiDefinitionActor, id: string) {
    const workspaceId = this.requireWorkspaceId(actor);
    const existing = await this.db.aiDefinition.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('AI definition not found');
    if (existing.source === 'SYSTEM')
      throw new BadRequestException('System AI definitions cannot be deleted');
    await this.db.aiDefinition.delete({ where: { id } });
    await this.audit(actor, 'AI_DEFINITION_DELETED', id, { key: existing.key });
    return { success: true };
  }

  async restoreDefault(actor: AiDefinitionActor, id: string) {
    const workspaceId = this.requireWorkspaceId(actor);
    const existing = await this.db.aiDefinition.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('AI definition not found');
    const defaults = DEFAULT_AI_DEFINITIONS.find((item) => item.key === existing.key);
    if (!defaults) throw new BadRequestException('No default definition exists for this key');
    const updated = await this.applyDefault(actor, existing, defaults, 'RESTORE_DEFAULT');
    await this.audit(actor, 'AI_DEFINITION_RESTORED', id, {
      key: existing.key,
      revision: updated.currentRevision,
    });
    return this.present(updated);
  }

  async restoreDefaults(actor: AiDefinitionActor) {
    const workspaceId = this.requireWorkspaceId(actor);
    const restored = [];
    for (const defaults of DEFAULT_AI_DEFINITIONS) {
      const existing = await this.db.aiDefinition.findUnique({
        where: { workspaceId_key: { workspaceId, key: defaults.key } },
      });
      if (!existing) {
        const seeded = await this.createSystemDefinition(
          defaults,
          actor.userId,
          'RESTORE_DEFAULT',
          workspaceId,
        );
        restored.push(this.present(seeded));
        continue;
      }
      const updated = await this.applyDefault(actor, existing, defaults, 'RESTORE_DEFAULTS');
      restored.push(this.present(updated));
    }
    await this.audit(actor, 'AI_DEFINITIONS_RESTORED', 'all', { count: restored.length });
    return { data: restored };
  }

  private async seedDefaults() {
    const workspace = await (this.db as any).workspace.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!workspace) return;

    for (const defaults of DEFAULT_AI_DEFINITIONS) {
      const existing = await this.db.aiDefinition.findUnique({
        where: { workspaceId_key: { workspaceId: workspace.id, key: defaults.key } },
      });
      if (existing) {
        if (!existing.workspaceId) {
          await this.db.aiDefinition.update({
            where: { id: existing.id },
            data: { workspaceId: workspace.id },
          });
        }
        continue;
      }
      await this.createSystemDefinition(defaults, null, 'SEED_DEFAULT', workspace.id);
    }
  }

  private async createSystemDefinition(
    defaults: DefaultAiDefinition,
    actorId: string | null,
    reason: string,
    workspaceId: string,
  ) {
    return (this.db as any).$transaction(async (tx: any) => {
      const item = await tx.aiDefinition.create({
        data: {
          ...defaults,
          workspaceId,
          source: 'SYSTEM',
          currentRevision: 1,
          createdBy: actorId,
          updatedBy: actorId,
        },
      });
      await tx.aiDefinitionRevision.create({ data: this.revisionData(item, actorId, reason) });
      return item;
    });
  }

  private async applyDefault(
    actor: AiDefinitionActor,
    existing: any,
    defaults: DefaultAiDefinition,
    reason: string,
  ) {
    await this.validateTools(defaults.allowedToolNames);
    const revision = existing.currentRevision + 1;
    return (this.db as any).$transaction(async (tx: any) => {
      const item = await tx.aiDefinition.update({
        where: { id: existing.id },
        data: { ...defaults, source: 'SYSTEM', currentRevision: revision, updatedBy: actor.userId },
      });
      await tx.aiDefinitionRevision.create({ data: this.revisionData(item, actor.userId, reason) });
      return item;
    });
  }

  private normalizeCreate(dto: CreateAiDefinitionDto) {
    return {
      key: dto.key?.trim() || undefined,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      systemPrompt: dto.systemPrompt.trim(),
      provider: dto.provider?.trim() || 'mock',
      model: dto.model?.trim() || null,
      enabled: dto.enabled ?? true,
      allowedToolNames: [...new Set(dto.allowedToolNames ?? [])],
      ...this.limits(dto),
    };
  }

  private normalizeUpdate(dto: UpdateAiDefinitionDto) {
    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description.trim() || null;
    if (dto.systemPrompt !== undefined) data.systemPrompt = dto.systemPrompt.trim();
    if (dto.provider !== undefined) data.provider = dto.provider.trim();
    if (dto.model !== undefined) data.model = dto.model.trim() || null;
    if (dto.enabled !== undefined) data.enabled = dto.enabled;
    if (dto.allowedToolNames !== undefined)
      data.allowedToolNames = [...new Set(dto.allowedToolNames)];
    Object.assign(data, this.limits(dto, false));
    return data;
  }

  private limits(dto: CreateAiDefinitionDto | UpdateAiDefinitionDto, includeDefaults = true) {
    const values: Record<string, number> = {};
    for (const key of Object.keys(DEFAULT_LIMITS) as Array<keyof typeof DEFAULT_LIMITS>) {
      const value = dto[key];
      if (value !== undefined) values[key] = value;
      else if (includeDefaults) values[key] = DEFAULT_LIMITS[key];
    }
    return values;
  }

  private async validateTools(names: string[]) {
    const definitions = this.tools.list() as AiToolDefinition[];
    const byName = new Map(definitions.map((tool) => [tool.name, tool]));
    for (const name of names) {
      const tool = byName.get(name);
      if (!tool) throw new BadRequestException(`Unknown AI tool in definition: ${name}`);
      if (tool.riskLevel === 'high')
        throw new BadRequestException(`High-risk AI tool is not allowed in a definition: ${name}`);
    }
  }

  private requireWorkspaceId(actor: AiDefinitionActor): string {
    const workspaceId = actor.workspaceId?.trim();
    if (!workspaceId)
      throw new BadRequestException('Workspace context is required for AI definition');
    return workspaceId;
  }

  private revisionData(item: any, actorId: string | null, changeReason: string) {
    const snapshot = Object.fromEntries(DEFINITION_FIELDS.map((field) => [field, item[field]]));
    return {
      definitionId: item.id,
      revision: item.currentRevision,
      snapshot,
      changedBy: actorId,
      changeReason,
    };
  }

  private present(item: any) {
    const tools = this.tools.list();
    const allowed = new Set(Array.isArray(item.allowedToolNames) ? item.allowedToolNames : []);
    const permissions = [
      ...new Set(tools.filter((tool) => allowed.has(tool.name)).map((tool) => tool.permission)),
    ];
    return {
      ...Object.fromEntries(DEFINITION_FIELDS.map((field) => [field, item[field]])),
      permissions,
    };
  }

  private slugify(value: string) {
    return (
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'definition'
    );
  }

  private audit(
    actor: AiDefinitionActor,
    action: string,
    targetId: string,
    details: Record<string, unknown>,
  ) {
    return this.db.activityLog.create({
      data: {
        ...getAuditContext(actor),
        action,
        target: 'ai_definition',
        targetId,
        details: details as any,
      },
    });
  }
}
