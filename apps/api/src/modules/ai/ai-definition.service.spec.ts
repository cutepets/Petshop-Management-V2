import { vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { AiDefinitionService } from './ai-definition.service';

const actor = { userId: 'admin-1', workspaceId: 'workspace-default' };
const defaultToolNames = [
  'search_customers',
  'search_pets',
  'search_products',
  'get_order',
  'get_inventory_summary',
  'get_product_inventory',
  'get_finance_summary',
  'run_readonly_diagnostics',
];

const definition = (overrides: Record<string, unknown> = {}) => ({
  id: 'definition-1',
  workspaceId: 'workspace-default',
  key: 'assistant.general',
  name: 'General assistant',
  description: 'General support',
  systemPrompt: 'Be careful.',
  provider: 'mock',
  model: 'default',
  enabled: true,
  source: 'SYSTEM',
  factoryVersion: 1,
  currentRevision: 2,
  maxInputChars: 12000,
  maxOutputTokens: 4096,
  timeoutMs: 30000,
  requestsPerMinute: 30,
  dailyTokenLimit: 100000,
  maxToolCalls: 10,
  maxConversationMessages: 50,
  allowedToolNames: ['search_customers'],
  createdBy: null,
  updatedBy: null,
  createdAt: new Date('2026-09-18T00:00:00.000Z'),
  updatedAt: new Date('2026-09-18T00:00:00.000Z'),
  ...overrides,
});

function buildService(
  existing: unknown = null,
  tools = defaultToolNames.map((name) => ({ name, riskLevel: 'low' })),
) {
  const tx = {
    aiDefinition: {
      create: vi.fn(async ({ data }) => definition(data)),
      update: vi.fn(async ({ data }) => definition(data)),
    },
    aiDefinitionRevision: { create: vi.fn().mockResolvedValue(undefined) },
  };
  const db = {
    aiDefinition: {
      findUnique: vi.fn().mockResolvedValue(existing),
      findFirst: vi.fn().mockResolvedValue(existing),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    },
    aiDefinitionRevision: { findMany: vi.fn().mockResolvedValue([]) },
    workspace: { findFirst: vi.fn().mockResolvedValue({ id: 'workspace-default' }) },
    activityLog: { create: vi.fn().mockResolvedValue(undefined) },
    $transaction: vi.fn(async (callback) => callback(tx)),
  };
  const registry = { list: vi.fn().mockReturnValue(tools) };
  return { service: new AiDefinitionService(db as any, registry as any), db, tx };
}

describe('AiDefinitionService', () => {
  it('deduplicates and validates the allowed tool list for custom definitions', async () => {
    const { service, tx } = buildService();

    await service.create(actor, {
      name: 'Custom assistant',
      systemPrompt: 'Use evidence.',
      provider: 'mock',
      allowedToolNames: ['search_customers', 'search_customers'],
    });

    expect(tx.aiDefinition.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        source: 'CUSTOM',
        allowedToolNames: ['search_customers'],
        createdBy: actor.userId,
      }),
    });
    expect(tx.aiDefinitionRevision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ changeReason: 'CREATE', revision: 1 }),
    });
  });

  it('rejects tools that are not registered', async () => {
    const { service } = buildService();

    await expect(
      service.create(actor, {
        name: 'Invalid assistant',
        systemPrompt: 'Use evidence.',
        provider: 'mock',
        allowedToolNames: ['missing_tool'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not allow system definitions to be deleted', async () => {
    const { service } = buildService(definition());

    await expect(service.remove(actor, 'definition-1')).rejects.toThrow('cannot be deleted');
  });

  it('restores the catalog snapshot and creates a new revision', async () => {
    const { service, tx, db } = buildService(
      definition({ currentRevision: 2, systemPrompt: 'Admin override.' }),
    );

    await service.restoreDefault(actor, 'definition-1');

    expect(db.aiDefinition.findFirst).toHaveBeenCalledWith({
      where: { id: 'definition-1', workspaceId: 'workspace-default' },
    });
    expect(tx.aiDefinition.update).toHaveBeenCalledWith({
      where: { id: 'definition-1' },
      data: expect.objectContaining({ source: 'SYSTEM', currentRevision: 3, factoryVersion: 1 }),
    });
    expect(tx.aiDefinitionRevision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ changeReason: 'RESTORE_DEFAULT', revision: 3 }),
    });
  });

  it('does not recreate defaults when the catalog keys already exist', async () => {
    const { service, db } = buildService(definition());
    db.aiDefinition.findUnique.mockResolvedValue(definition());

    await service.onModuleInit();

    expect(db.aiDefinition.findUnique).toHaveBeenCalledTimes(2);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('returns identity fields required by assignment and UI list keys', async () => {
    const item = definition();
    const { service, db } = buildService(item);
    db.aiDefinition.findMany.mockResolvedValue([item]);

    await expect(service.list(actor)).resolves.toEqual([
      expect.objectContaining({ id: 'definition-1', key: 'assistant.general' }),
    ]);
  });
});
