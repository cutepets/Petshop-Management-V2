import { vi } from 'vitest';
import { OrderCatalogService } from './order-catalog.service.js';

describe('OrderCatalogService', () => {
  const buildDb = () => ({
    product: {
      findMany: vi.fn(),
    },
    service: {
      findMany: vi.fn(),
    },
    productSalesDaily: {
      groupBy: vi.fn(),
    },
    combo: {
      findMany: vi.fn(),
    },
    branchStock: {
      findMany: vi.fn(),
    },
  });

  it('returns active products enriched with product and variant sales metrics', async () => {
    const db = buildDb();
    db.product.findMany.mockResolvedValue([
      {
        id: 'product-1',
        name: 'Food',
        variants: [{ id: 'variant-1', productId: 'product-1' }],
      },
    ]);
    db.productSalesDaily.groupBy
      .mockResolvedValueOnce([
        {
          productId: 'product-1',
          productVariantId: null,
          _sum: { quantitySold: 3, revenue: 300_000 },
        },
        {
          productId: 'product-1',
          productVariantId: 'variant-1',
          _sum: { quantitySold: 2, revenue: 250_000 },
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const service = new OrderCatalogService(db as any);

    const products = await service.getProducts();

    expect(db.product.findMany).toHaveBeenCalledWith({
      where: { isActive: true, deletedAt: null },
      include: {
        variants: {
          where: { isActive: true, deletedAt: null },
          include: {
            branchStocks: { include: { branch: { select: { name: true } } } },
          },
        },
        branchStocks: { include: { branch: { select: { name: true } } } },
      },
      orderBy: { name: 'asc' },
    });
    expect(products).toHaveLength(1);
    const product = products[0]!;
    expect(product.soldCount).toBe(5);
    expect(product.salesMetrics.totalRevenue).toBe(550_000);
    expect(product.variants).toHaveLength(1);
    const variant = product.variants[0]!;
    expect(variant.soldCount).toBe(2);
    expect(variant.salesMetrics.totalRevenue).toBe(250_000);
  });

  it('returns active services with active variants', async () => {
    const db = buildDb();
    db.service.findMany.mockResolvedValue([{ id: 'service-1' }]);
    const service = new OrderCatalogService(db as any);

    await expect(service.getServices()).resolves.toEqual([{ id: 'service-1' }]);
    expect(db.service.findMany).toHaveBeenCalledWith({
      where: { isActive: true, deletedAt: null },
      include: { variants: { where: { isActive: true, deletedAt: null } } },
      orderBy: { name: 'asc' },
    });
  });

  it('calculates sellable fixed Combo quantity from the limiting component', async () => {
    const db = buildDb();
    db.combo.findMany.mockResolvedValue([
      {
        id: 'combo-1',
        code: 'WANPY30',
        name: 'Gói chăm sóc',
        description: null,
        image: null,
        versions: [
          {
            id: 'version-1',
            basePrice: 500_000,
            components: [
              {
                id: 'component-a',
                productId: 'product-a',
                productVariantId: null,
                quantity: 1,
                product: { id: 'product-a', name: 'A' },
                productVariant: null,
              },
              {
                id: 'component-b',
                productId: 'product-b',
                productVariantId: null,
                quantity: 2,
                product: { id: 'product-b', name: 'B' },
                productVariant: null,
              },
              {
                id: 'component-c',
                productId: 'product-c',
                productVariantId: null,
                quantity: 3,
                product: { id: 'product-c', name: 'C' },
                productVariant: null,
              },
            ],
          },
        ],
      },
    ]);
    db.branchStock.findMany.mockResolvedValue([
      {
        branchId: 'branch-1',
        productId: 'product-a',
        productVariantId: null,
        stock: 90,
        reservedStock: 0,
      },
      {
        branchId: 'branch-1',
        productId: 'product-b',
        productVariantId: null,
        stock: 10,
        reservedStock: 0,
      },
      {
        branchId: 'branch-1',
        productId: 'product-c',
        productVariantId: null,
        stock: 40,
        reservedStock: 0,
      },
    ]);

    const service = new OrderCatalogService(db as any);
    const combos = await service.getCombos({
      workspaceId: 'workspace-1',
      role: 'ADMIN',
      permissions: [],
      branchId: 'branch-1',
      authorizedBranchIds: ['branch-1'],
    } as any);
    const combo = combos[0]!;

    expect(combo.code).toBe('WANPY30');
    expect(combo.sku).toBe('WANPY30');
    expect(combo.availableStock).toBe(5);
    expect(combo.comboAvailability).toEqual(
      expect.objectContaining({
        availableCombos: 5,
        limitingComponent: expect.objectContaining({ key: 'component-b', capacity: 5 }),
      }),
    );
    expect(combo.branchStocks).toEqual([
      expect.objectContaining({ branchId: 'branch-1', availableStock: 5 }),
    ]);
  });

  it('uses canonical base and sole variant stock for POS Combo availability', async () => {
    const db = buildDb();
    db.combo.findMany.mockResolvedValue([
      {
        id: 'combo-variant-stock',
        name: 'Variant Combo',
        description: null,
        image: null,
        versions: [
          {
            id: 'version-variant-stock',
            basePrice: 500_000,
            components: [
              {
                id: 'component-a',
                productId: 'product-a',
                productVariantId: 'variant-a',
                quantity: 2,
                product: { id: 'product-a', name: 'A' },
                productVariant: { id: 'variant-a', name: 'A' },
              },
            ],
          },
        ],
      },
    ]);
    db.product.findMany.mockResolvedValue([
      {
        id: 'product-a',
        variants: [{ id: 'variant-a', conversions: null }],
      },
    ]);
    db.branchStock.findMany.mockResolvedValue([
      {
        branchId: 'branch-1',
        productId: 'product-a',
        productVariantId: null,
        stock: 6,
        reservedStock: 0,
      },
      {
        branchId: 'branch-1',
        productId: 'product-a',
        productVariantId: 'variant-a',
        stock: 4,
        reservedStock: 0,
      },
    ]);

    const service = new OrderCatalogService(db as any);
    const combos = await service.getCombos({
      workspaceId: 'workspace-1',
      role: 'ADMIN',
      permissions: [],
      branchId: 'branch-1',
      authorizedBranchIds: ['branch-1'],
    } as any);

    expect(combos[0]?.availableStock).toBe(5);
    expect(combos[0]?.comboAvailability).toEqual(
      expect.objectContaining({
        availableCombos: 5,
        onHandCombos: 5,
      }),
    );
  });

  it('returns combo stock for every authorized branch so POS can switch branches', async () => {
    const db = buildDb();
    db.combo.findMany.mockResolvedValue([
      {
        id: 'combo-multi-branch',
        name: 'Multi branch combo',
        description: null,
        image: null,
        versions: [
          {
            id: 'version-multi-branch',
            basePrice: 300_000,
            components: [
              {
                id: 'component-a',
                productId: 'product-a',
                productVariantId: null,
                quantity: 1,
                product: { id: 'product-a', name: 'A' },
                productVariant: null,
              },
            ],
          },
        ],
      },
    ]);
    db.branchStock.findMany.mockResolvedValue([
      {
        branchId: 'branch-1',
        productId: 'product-a',
        productVariantId: null,
        stock: 0,
        reservedStock: 0,
      },
      {
        branchId: 'branch-2',
        productId: 'product-a',
        productVariantId: null,
        stock: 12,
        reservedStock: 2,
      },
    ]);

    const service = new OrderCatalogService(db as any);
    const combos = await service.getCombos({
      workspaceId: 'workspace-1',
      role: 'ADMIN',
      permissions: [],
      branchId: 'branch-1',
      authorizedBranchIds: ['branch-1', 'branch-2'],
    } as any);

    expect(db.branchStock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ branchId: { in: ['branch-1', 'branch-2'] } }),
      }),
    );
    expect(combos[0]?.availableStock).toBe(10);
    expect(combos[0]?.branchStocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ branchId: 'branch-1', availableStock: 0 }),
        expect.objectContaining({ branchId: 'branch-2', availableStock: 10 }),
      ]),
    );
  });
});
