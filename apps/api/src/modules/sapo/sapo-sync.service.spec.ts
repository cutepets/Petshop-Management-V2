import { SapoSyncService } from './sapo-sync.service.js';

describe('SapoSyncService', () => {
  const buildDb = () => ({
    $transaction: jest.fn(async (callback: any) => callback(buildTx())),
  });

  const buildTx = () => ({
    externalEntityMap: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    product: {
      create: jest.fn(async ({ data }) => ({ id: 'local-product-1', ...data })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    productVariant: {
      create: jest.fn(async ({ data }) => ({ id: 'local-variant-1', ...data })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    branch: {
      upsert: jest.fn(async ({ create }) => ({ id: 'branch-1', ...create })),
    },
    branchStock: {
      upsert: jest.fn(),
    },
    order: {
      create: jest.fn(async ({ data }) => ({ id: 'local-order-1', ...data })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    orderItem: {
      deleteMany: jest.fn(),
      create: jest.fn(async ({ data }) => ({ id: 'local-order-item-1', ...data })),
    },
    externalSyncConflict: {
      create: jest.fn(),
    },
    externalConnection: {
      findFirst: jest.fn(),
      upsert: jest.fn(),
    },
  });

  it('imports a clean-tenant catalog product and maps Sapo IDs without requiring SKU', async () => {
    const tx = buildTx();
    const db = { $transaction: jest.fn(async (callback: any) => callback(tx)) };
    const service = new SapoSyncService(db as any);

    await service.importCatalogProduct(
      {
        product: {
          externalId: '1003',
          name: 'Sua tam',
          slug: null,
          brand: null,
          category: null,
          tags: [],
          description: null,
          imageUrl: null,
          isActive: true,
          metadata: { source: 'sapo' },
        },
        variants: [
          {
            externalId: '2201',
            externalProductId: '1003',
            name: 'Default',
            variantLabel: null,
            sku: null,
            barcode: null,
            price: 90000,
            costPrice: null,
            unit: 'cai',
            isActive: true,
            metadata: { source: 'sapo' },
          },
        ],
        inventoryPositions: [],
      },
      'workspace-a',
    );

    expect(tx.product.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Sua tam',
        sku: null,
        barcode: null,
        price: 90000,
      }),
    });
    expect(tx.externalEntityMap.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspaceId_provider_entityType_externalId: {
            workspaceId: 'workspace-a',
            provider: 'SAPO',
            entityType: 'PRODUCT',
            externalId: '1003',
          },
        },
        create: expect.objectContaining({
          workspaceId: 'workspace-a',
          localId: 'local-product-1',
          confidence: 1,
          syncStatus: 'SYNCED',
        }),
      }),
    );
  });

  it('mirrors Sapo orders into local order and only creates product lines with variant mapping', async () => {
    const tx = buildTx();
    tx.externalEntityMap.findUnique.mockImplementation(async ({ where }) => {
      const key = where.workspaceId_provider_entityType_externalId;
      if (key.entityType === 'ORDER') return null;
      if (key.entityType === 'LOCATION' && key.externalId === '54943')
        return { localId: 'branch-1' };
      if (key.entityType === 'PRODUCT' && key.externalId === '1001')
        return { localId: 'local-product-1' };
      if (key.entityType === 'VARIANT' && key.externalId === '2001')
        return { localId: 'local-variant-1' };
      return null;
    });
    const db = { $transaction: jest.fn(async (callback: any) => callback(tx)) };
    const service = new SapoSyncService(db as any);

    await service.recordOrderMirror(
      {
        order: {
          externalId: '3001',
          externalLocationId: '54943',
          orderNumber: '1001',
          customerName: 'Nguyen Van A',
          customerExternalId: '4001',
          status: 'COMPLETED',
          paymentStatus: 'PAID',
          fulfillmentStatus: 'FULFILLED',
          subtotal: 200000,
          discount: 10000,
          taxTotal: 0,
          shippingFee: 0,
          total: 190000,
          paidAmount: 190000,
          remainingAmount: 0,
          notes: 'Giao trong ngay',
          processedAt: new Date('2026-05-16T03:00:00Z'),
          metadata: { source: 'sapo' },
        },
        lines: [
          {
            externalId: '5001',
            externalProductId: '1001',
            externalVariantId: '2001',
            sku: 'SKU-001',
            description: 'Pate ca ngu',
            quantity: 2,
            unitPrice: 100000,
            discount: 10000,
            vatRate: 8,
            subtotal: 190000,
            metadata: { source: 'sapo' },
          },
        ],
      },
      'workspace-a',
    );

    expect(tx.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderNumber: '1001',
        customerName: 'Nguyen Van A',
        branchId: 'branch-1',
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        total: 190000,
      }),
    });
    expect(tx.orderItem.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: 'local-order-1',
        productId: 'local-product-1',
        productVariantId: 'local-variant-1',
        sku: 'SKU-001',
        type: 'PRODUCT',
        quantity: 2,
        unitPrice: 100000,
        subtotal: 190000,
      }),
    });
  });

  it('stores Sapo connection mode used by local write policy', async () => {
    const tx = buildTx();
    const db = { $transaction: jest.fn(async (callback: any) => callback(tx)) };
    const service = new SapoSyncService(db as any);

    await service.upsertConnection({
      workspaceId: 'workspace-a',
      tenantDomain: 'cutepets-pk.mysapogo.com',
      mode: 'SAPO_LINKED',
      scopes: ['read_products', 'read_orders'],
    });

    expect(tx.externalConnection.upsert).toHaveBeenCalledWith({
      where: {
        workspaceId_provider_tenantDomain: {
          workspaceId: 'workspace-a',
          provider: 'SAPO',
          tenantDomain: 'cutepets-pk.mysapogo.com',
        },
      },
      create: expect.objectContaining({
        workspaceId: 'workspace-a',
        provider: 'SAPO',
        tenantDomain: 'cutepets-pk.mysapogo.com',
        mode: 'SAPO_LINKED',
        scopes: 'read_products read_orders',
      }),
      update: expect.objectContaining({
        mode: 'SAPO_LINKED',
        scopes: 'read_products read_orders',
      }),
    });
  });
});
