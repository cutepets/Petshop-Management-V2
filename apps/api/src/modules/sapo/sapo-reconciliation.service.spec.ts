import { vi } from 'vitest';
import { SapoReconciliationService } from './sapo-reconciliation.service.js';

describe('SapoReconciliationService', () => {
  const buildDb = () => ({
    externalEntityMap: {
      findMany: vi.fn(),
    },
    branch: {
      findUnique: vi.fn(),
    },
    product: {
      findUnique: vi.fn(),
    },
    productVariant: {
      findUnique: vi.fn(),
    },
    order: {
      findUnique: vi.fn(),
    },
    externalSyncConflict: {
      create: vi.fn(),
    },
  });

  it('creates conflicts for mapped Sapo entities whose local record is missing', async () => {
    const db = buildDb();
    db.externalEntityMap.findMany.mockResolvedValue([
      { entityType: 'PRODUCT', externalId: '1001', localId: 'missing-product' },
      { entityType: 'VARIANT', externalId: '2001', localId: 'local-variant' },
    ]);
    db.product.findUnique.mockResolvedValue(null);
    db.productVariant.findUnique.mockResolvedValue({ id: 'local-variant' });
    const service = new SapoReconciliationService(db as any);

    const result = await service.reconcileMappings('workspace-a');

    expect(result).toEqual({ checked: 2, conflicts: 1 });
    expect(db.externalSyncConflict.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        provider: 'SAPO',
        workspaceId: 'workspace-a',
        entityType: 'PRODUCT',
        externalId: '1001',
        reason: 'LOCAL_RECORD_MISSING',
        status: 'OPEN',
      }),
    });
  });
});
