import { ForbiddenException } from '@nestjs/common';
import { AiToolRegistryService } from './ai-tool-registry.service';

const actor = { userId: 'user-1', role: 'STAFF', permissions: ['customer.read'] };

function buildRegistry() {
  return new AiToolRegistryService(
    { findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }) } as any,
    {
      findAllProducts: jest.fn().mockResolvedValue({ data: [], total: 0 }),
      findProductsForAi: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    } as any,
    { findOne: jest.fn() } as any,
    {
      getInventoryHealth: jest.fn().mockResolvedValue({ data: { items: [], summary: {} } }),
      findTransactions: jest.fn(),
    } as any,
    { findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }) } as any,
    { getPetDetail: jest.fn() } as any,
    {
      run: jest.fn().mockResolvedValue({
        status: 'ok',
        summary: 'ok',
        findings: [],
        evidence: [],
        recommendedActions: [],
        generatedAt: new Date().toISOString(),
      }),
    } as any,
  );
}

describe('AiToolRegistryService', () => {
  it('exposes definitions without executable handlers', () => {
    const definitions = buildRegistry().list();
    expect(definitions).toHaveLength(8);
    expect(definitions.map((tool) => tool.name)).toContain('run_readonly_diagnostics');
    expect(definitions.map((tool) => tool.name)).not.toContain('list_sync_conflicts');
    expect(definitions.map((tool) => tool.name)).not.toContain('resolve_sync_conflict');
    expect(definitions.every((tool) => !('handler' in tool))).toBe(true);
  });

  it('filters advertised tools by actor permission', () => {
    const definitions = buildRegistry().list({ ...actor, permissions: ['customer.read'] });
    expect(definitions.map((tool) => tool.name)).toContain('search_customers');
    expect(definitions.map((tool) => tool.name)).not.toContain('search_products');
    expect(definitions.map((tool) => tool.name)).not.toContain('run_readonly_diagnostics');
  });

  it('enforces the tool permission and rejects unknown tools', async () => {
    const registry = buildRegistry();
    await expect(
      registry.execute('get_finance_summary', {}, { actor, requestId: 'r-1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      registry.execute('does_not_exist', {}, { actor, requestId: 'r-2' }),
    ).rejects.toThrow('Unknown AI tool');
  });

  it('returns a structured empty result for a search with no matches', async () => {
    const output = await buildRegistry().execute(
      'search_customers',
      {},
      { actor, requestId: 'r-3' },
    );
    expect(output).toMatchObject({ status: 'empty', findings: [], summary: '0 customers matched' });
    expect(output.evidence[0]).toMatchObject({ source: 'CustomerService.findAll' });
  });

  it('returns canonical product inventory rows with branch identity', async () => {
    const inventory = {
      findProductsForAi: jest.fn().mockResolvedValue({
        data: [
          {
            product: { id: 'product-1', name: 'Cat litter', sku: 'CAT-5L' },
            variant: { id: 'variant-1', name: 'Cat litter 5L', sku: 'CAT-5L-1' },
            branch: { id: 'branch-1', code: 'NK', name: 'Nguyen Khang' },
            stock: { onHand: 120, reserved: 0, available: 120, incoming: 0, min: 5 },
          },
        ],
        total: 1,
      }),
    } as any;
    const registry = new AiToolRegistryService(
      { findAll: jest.fn() } as any,
      inventory,
      { findOne: jest.fn() } as any,
      { getInventoryHealth: jest.fn(), findTransactions: jest.fn() } as any,
      { findAll: jest.fn() } as any,
      { getPetDetail: jest.fn() } as any,
      { run: jest.fn() } as any,
    );

    const output = await registry.execute(
      'get_product_inventory',
      { search: 'Cat litter', branchName: 'Nguyen Khang' },
      {
        actor: {
          ...actor,
          permissions: ['inventory.read'],
          branchId: 'branch-1',
          authorizedBranchIds: ['branch-1'],
        },
        requestId: 'r-inventory',
      },
    );

    expect(output).toMatchObject({ status: 'ok', summary: '1 inventory rows matched' });
    expect(output.findings[0]).toMatchObject({
      branch: { name: 'Nguyen Khang' },
      stock: { onHand: 120, available: 120 },
    });
  });

  it('validates advertised tool schemas before invoking a handler', async () => {
    const registry = buildRegistry();
    await expect(
      registry.execute('list_sync_conflicts', {}, { actor, requestId: 'r-4' }),
    ).rejects.toThrow('Unknown AI tool');
    await expect(
      registry.execute('resolve_sync_conflict', {}, { actor, requestId: 'r-5' }),
    ).rejects.toThrow('Unknown AI tool');
  });
});
