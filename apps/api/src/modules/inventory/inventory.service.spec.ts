import { InventoryService } from './inventory.service.js';

describe('InventoryService', () => {
  it('creates a unit in the active workspace and trims its name', async () => {
    const db = {
      unit: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'unit-1', workspaceId: 'workspace-a', name: 'Thùng' }),
      },
    };
    const service = new InventoryService(db as any);

    const result = await service.createUnit({ name: '  Thùng  ' }, {
      workspaceId: 'workspace-a',
    } as any);

    expect(db.unit.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'workspace-a',
        name: 'Thùng',
        description: null,
        isActive: true,
      },
    });
    expect(result.data).toEqual(expect.objectContaining({ name: 'Thùng' }));
  });

  it('reuses an existing unit when quick-add races or differs only by case', async () => {
    const existing = { id: 'unit-1', workspaceId: 'workspace-a', name: 'Thùng' };
    const db = {
      unit: {
        findFirst: jest.fn().mockResolvedValue(existing),
        create: jest.fn(),
      },
    };
    const service = new InventoryService(db as any);

    const result = await service.createUnit({ name: 'thùng' }, {
      workspaceId: 'workspace-a',
    } as any);

    expect(db.unit.create).not.toHaveBeenCalled();
    expect(result).toEqual({ success: true, data: existing });
  });

  it('creates a brand in the active workspace', async () => {
    const db = {
      brand: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'brand-1', workspaceId: 'workspace-a', name: 'Royal Canin' }),
      },
    };
    const service = new InventoryService(db as any);

    await service.createBrand({ name: ' Royal Canin ' }, { workspaceId: 'workspace-a' } as any);

    expect(db.brand.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'workspace-a',
        name: 'Royal Canin',
        description: null,
        isActive: true,
      },
    });
  });

  it('creates a category in the active workspace', async () => {
    const db = {
      category: {
        create: jest
          .fn()
          .mockResolvedValue({ id: 'category-1', workspaceId: 'workspace-a', name: 'Thức ăn' }),
      },
    };
    const service = new InventoryService(db as any);

    await service.createCategory({ name: ' Thức ăn ', targetSpecies: 'DOG' }, {
      workspaceId: 'workspace-a',
    } as any);

    expect(db.category.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'workspace-a',
        name: 'Thức ăn',
        parentId: null,
        description: null,
        targetSpecies: 'DOG',
        isActive: true,
      },
    });
  });

  it('creates a price book in the active workspace', async () => {
    const db = {
      priceBook: {
        create: jest
          .fn()
          .mockResolvedValue({ id: 'price-book-1', workspaceId: 'workspace-a', name: 'Giá lẻ' }),
      },
    };
    const service = new InventoryService(db as any);

    await service.createPriceBook({ name: ' Giá lẻ ', channel: 'GENERAL', sortOrder: 2 }, {
      workspaceId: 'workspace-a',
    } as any);

    expect(db.priceBook.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'workspace-a',
        name: 'Giá lẻ',
        channel: 'GENERAL',
        branchIds: null,
        isDefault: false,
        isActive: true,
        sortOrder: 2,
      },
    });
  });

  it('adds incoming and reserved quantities to product branch stocks', async () => {
    const db = {
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-1',
            name: 'Cat litter',
            branchStocks: [
              {
                id: 'stock-1',
                branchId: 'branch-1',
                productId: 'product-1',
                productVariantId: null,
                stock: 10,
                reservedStock: 1,
                minStock: 5,
              },
            ],
            variants: [],
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
      stockReceiptItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            productId: 'product-1',
            productVariantId: null,
            quantity: 7,
            receivedQuantity: 2,
            closedQuantity: 1,
            receipt: {
              branchId: 'branch-1',
              status: 'DRAFT',
              receiptStatus: 'DRAFT',
            },
          },
        ]),
      },
      orderItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            productId: 'product-1',
            productVariantId: null,
            quantity: 3,
            stockExportedAt: null,
            order: {
              branchId: 'branch-1',
              status: 'PROCESSING',
            },
          },
        ]),
      },
    };
    const service = new InventoryService(db as any);

    const result = await service.findAllProducts({ page: 1, limit: 20 });

    expect(result.data[0].branchStocks[0]).toEqual(
      expect.objectContaining({
        stock: 10,
        reservedStock: 4,
        incomingStock: 4,
      }),
    );
  });

  it('normalizes variant stock with branch identity for AI queries', async () => {
    const db = {
      branch: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'branch-1', code: 'NK', name: 'Nguyen Khang' }]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-1',
            name: 'Cat litter',
            sku: 'CAT-5L',
            unit: 'tui',
            branchStocks: [],
            variants: [
              {
                id: 'variant-1',
                name: 'Cat litter 5L',
                sku: 'CAT-5L-1',
                variantLabel: '5L',
                unitLabel: 'tui',
                branchStocks: [
                  {
                    branchId: 'branch-1',
                    productVariantId: 'variant-1',
                    stock: 120,
                    reservedStock: 0,
                    minStock: 5,
                  },
                ],
              },
            ],
          },
        ]),
      },
      stockReceiptItem: { findMany: jest.fn().mockResolvedValue([]) },
      orderItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new InventoryService(db as any);

    const result = await service.findProductsForAi(
      { search: 'Cat litter', branchName: 'nguyen khang' },
      ['branch-1'],
    );

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      product: { id: 'product-1' },
      variant: { id: 'variant-1', sku: 'CAT-5L-1' },
      branch: { id: 'branch-1', name: 'Nguyen Khang' },
      stock: { onHand: 120, reserved: 0, available: 120 },
    });
  });

  it('exports only the requested product page and selected columns', async () => {
    const db = {
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-1',
            name: 'Cat food',
            price: 120000,
            costPrice: 80000,
            category: 'Food',
            isActive: true,
            branchStocks: [],
            variants: [
              { id: 'variant-1', name: 'Cat food', sku: 'CAT-FOOD', unit: 'bag', conversions: [] },
            ],
          },
        ]),
        count: jest.fn().mockResolvedValue(3),
      },
      priceBook: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'retail', name: 'Gia le', isDefault: true, sortOrder: 1 }]),
      },
      stockReceiptItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      orderItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new InventoryService(db as any);

    const result = await service.exportProducts({
      scope: 'page',
      filters: { page: 2, limit: 1, category: 'Food' },
      columns: ['groupCode', 'sku', 'productName'],
      priceBookColumns: [],
    });

    expect(db.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 1,
        take: 1,
      }),
    );
    expect(result.data.rows).toEqual([
      {
        groupCode: 'CAT-FOOD',
        sku: 'CAT-FOOD',
        productName: 'Cat food',
        priceBookValues: {},
      },
    ]);
    expect(result.data.summary).toEqual(
      expect.objectContaining({
        scope: 'page',
        productCount: 1,
        rowCount: 1,
      }),
    );
  });

  it('exports only selected product IDs when scope is selected', async () => {
    const db = {
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-1',
            name: 'Cat food',
            price: 120000,
            branchStocks: [],
            variants: [
              { id: 'variant-1', name: 'Cat food', sku: 'CAT-FOOD', unit: 'bag', conversions: [] },
            ],
          },
          {
            id: 'product-2',
            name: 'Dog food',
            price: 150000,
            branchStocks: [],
            variants: [
              { id: 'variant-2', name: 'Dog food', sku: 'DOG-FOOD', unit: 'bag', conversions: [] },
            ],
          },
        ]),
        count: jest.fn().mockResolvedValue(2),
      },
      priceBook: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      stockReceiptItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      orderItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new InventoryService(db as any);

    const result = await service.exportProducts({
      scope: 'selected',
      productIds: ['product-2'],
      columns: ['groupCode', 'productName'],
    });

    expect(result.data.rows).toEqual([
      expect.objectContaining({ groupCode: 'DOG-FOOD', productName: 'Dog food' }),
    ]);
    expect(result.data.rows).toHaveLength(1);
  });

  it('maps legacy basePrice to canonical service price at the API boundary', async () => {
    const db = {
      service: {
        create: jest.fn().mockResolvedValue({ id: 'service-1', price: 150000 }),
      },
    };
    const service = new InventoryService(db as any);

    await service.createService(
      {
        name: 'Basic grooming',
        type: 'GROOMING',
        basePrice: 150000,
        duration: 45,
      },
      { workspaceId: 'workspace-a' } as any,
    );

    expect(db.service.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workspaceId: 'workspace-a',
        price: 150000,
        durationMinutes: 45,
      }),
    });
    expect(db.service.create.mock.calls[0][0].data).not.toHaveProperty('basePrice');
  });

  it('archives services instead of deleting their history', async () => {
    const db = {
      service: {
        findFirst: jest.fn().mockResolvedValue({ id: 'service-1' }),
        update: jest.fn().mockResolvedValue({ id: 'service-1', isActive: false }),
      },
    };
    const service = new InventoryService(db as any);

    await service.removeService('service-1', { workspaceId: 'workspace-a' } as any);

    expect(db.service.update).toHaveBeenCalledWith({
      where: { id: 'service-1' },
      data: expect.objectContaining({ isActive: false, deletedAt: expect.any(Date) }),
    });
  });

  it('previews service Excel rows grouped by the main code', async () => {
    const db = {
      service: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new InventoryService(db as any);

    const result = await service.previewServiceImport(
      {
        mode: 'create',
        rows: [
          {
            groupCode: 'GROOM-01',
            rowType: 'SERVICE',
            code: 'GROOM-01',
            name: 'Grooming',
            price: 100000,
          },
          {
            groupCode: 'GROOM-01',
            rowType: 'VARIANT',
            code: 'GROOM-01-S',
            name: 'Small pet',
            price: 80000,
          },
        ],
      },
      { workspaceId: 'workspace-a' } as any,
    );

    expect(result.data.canCommit).toBe(true);
    expect(result.data.summary.groupCount).toBe(1);
    expect(result.data.summary.validRows).toBe(2);
    expect(result.data.groups[0]).toEqual(
      expect.objectContaining({ groupCode: 'GROOM-01', valid: true }),
    );
  });

  it('rejects a service Excel update when the main code is missing', async () => {
    const db = { service: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new InventoryService(db as any);

    const result = await service.previewServiceImport(
      {
        mode: 'update',
        rows: [
          { groupCode: 'MISSING', rowType: 'SERVICE', code: 'MISSING', name: 'Missing', price: 1 },
        ],
      },
      { workspaceId: 'workspace-a' } as any,
    );

    expect(result.data.canCommit).toBe(false);
    expect(result.data.items[0]?.action).toBe('skip');
    expect(result.data.items[0]?.messages.join(' ')).toContain('Không tìm thấy dịch vụ');
  });
});
