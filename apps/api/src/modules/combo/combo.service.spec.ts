import { ComboService } from './combo.service';

const actor = {
  userId: 'user-1',
  workspaceId: 'workspace-a',
  workspaceRole: 'ADMIN',
  permissions: ['combo.read', 'combo.create', 'combo.update'],
  branchId: 'branch-a',
  allowedBranchIds: ['branch-a'],
} as any;

describe('ComboService', () => {
  it('always scopes combo listing to the actor workspace', async () => {
    const db = {
      combo: { findMany: jest.fn().mockResolvedValue([{ id: 'combo-1' }]) },
    };
    const service = new ComboService(db as any);

    await expect(service.findAll(actor, { includeInactive: false })).resolves.toEqual({
      items: [{ id: 'combo-1' }],
      total: 1,
    });
    expect(db.combo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: 'workspace-a', isActive: true }),
      }),
    );
  });

  it('creates an official version and archives the previous version', async () => {
    const createdVersion = { id: 'version-2', status: 'PUBLISHED' };
    const tx = {
      comboVersion: {
        findFirst: jest.fn().mockResolvedValue({ version: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue(createdVersion),
      },
    };
    const db = {
      combo: { findFirst: jest.fn().mockResolvedValue({ id: 'combo-1' }) },
      product: { findMany: jest.fn().mockResolvedValue([{ id: 'product-a', variants: [] }]) },
      productVariant: {
        findMany: jest.fn().mockResolvedValue([{ id: 'variant-a', productId: 'product-a' }]),
      },
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ComboService(db as any);

    await expect(
      service.createVersion(actor, 'combo-1', {
        basePrice: 199,
        priceMode: 'FIXED' as any,
        vat: 0,
        components: [
          { productId: 'product-a', productVariantId: 'variant-a', quantity: 2, sortOrder: 0 },
        ],
      }),
    ).resolves.toBe(createdVersion);

    expect(tx.comboVersion.updateMany).toHaveBeenCalledWith({
      where: { comboId: 'combo-1', status: 'PUBLISHED' },
      data: { status: 'ARCHIVED' },
    });
    expect(tx.comboVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          comboId: 'combo-1',
          version: 2,
          status: 'PUBLISHED',
          publishedBy: 'user-1',
          publishedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('rejects a combo version with fewer than two total component units', async () => {
    const db = {
      combo: { findFirst: jest.fn().mockResolvedValue({ id: 'combo-1' }) },
      product: { findMany: jest.fn().mockResolvedValue([{ id: 'product-a', variants: [] }]) },
      productVariant: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ComboService(db as any);

    await expect(
      service.createVersion(actor, 'combo-1', {
        basePrice: 199,
        priceMode: 'FIXED' as any,
        vat: 0,
        components: [{ productId: 'product-a', quantity: 1, sortOrder: 0 }],
      }),
    ).rejects.toThrow('tối thiểu là 2');
  });

  it('deletes a combo instead of archiving it', async () => {
    const db = {
      combo: {
        findFirst: jest.fn().mockResolvedValue({ id: 'combo-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'combo-1' }),
      },
    };
    const service = new ComboService(db as any);

    await expect(service.archive(actor, 'combo-1')).resolves.toEqual({ id: 'combo-1' });
    expect(db.combo.delete).toHaveBeenCalledWith({ where: { id: 'combo-1' } });
  });

  it('returns combo sales history within the actor branch scope', async () => {
    const rows = [{ id: 'order-item-1', quantity: 2, subtotal: 500 }];
    const db = {
      combo: { findFirst: jest.fn().mockResolvedValue({ id: 'combo-1' }) },
      orderItem: {
        findMany: jest.fn().mockResolvedValue(rows),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const service = new ComboService(db as any);

    await expect(
      service.salesHistory(actor, 'combo-1', { page: 1, limit: 10 }),
    ).resolves.toMatchObject({
      data: rows,
      total: 1,
      totalPages: 1,
    });
    expect(db.orderItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { comboId: 'combo-1', order: { branchId: { in: ['branch-a'] } } },
      }),
    );
  });

  it('previews combo Excel master and component sheets by SKU', async () => {
    const db = {
      combo: { findMany: jest.fn().mockResolvedValue([]) },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-a',
            variants: [{ id: 'variant-a', sku: 'A-001', productId: 'product-a' }],
          },
          {
            id: 'product-b',
            variants: [{ id: 'variant-b', sku: 'B-001', productId: 'product-b' }],
          },
        ]),
      },
    };
    const service = new ComboService(db as any);

    const result = await service.previewExcelImport(actor, {
      mode: 'create',
      rows: [{ groupCode: 'COMBO-01', name: 'Basic kit', version: 1, basePrice: 200 }],
      components: [
        { groupCode: 'COMBO-01', version: 1, componentSku: 'A-001', quantity: 1, sortOrder: 0 },
        { groupCode: 'COMBO-01', version: 1, componentSku: 'B-001', quantity: 1, sortOrder: 1 },
      ],
    });

    expect(result.data.canCommit).toBe(true);
    expect(result.data.summary.componentCount).toBe(2);
    expect(result.data.groups[0]).toEqual(
      expect.objectContaining({ groupCode: 'COMBO-01', valid: true }),
    );
  });

  it('rejects combo Excel components whose SKU is not found', async () => {
    const db = {
      combo: { findMany: jest.fn().mockResolvedValue([]) },
      product: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ComboService(db as any);

    const result = await service.previewExcelImport(actor, {
      mode: 'create',
      rows: [{ groupCode: 'COMBO-01', name: 'Basic kit', version: 1, basePrice: 200 }],
      components: [
        { groupCode: 'COMBO-01', version: 1, componentSku: 'UNKNOWN', quantity: 2, sortOrder: 0 },
      ],
    });

    expect(result.data.canCommit).toBe(false);
    expect(result.data.items[0]?.action).toBe('skip');
    expect(result.data.items[0]?.messages.join(' ')).toContain('không tìm thấy SKU');
  });

  it('returns five sellable combos for the documented A/B/C example', async () => {
    const db = {
      combo: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'combo-1',
          versions: [
            {
              id: 'version-1',
              version: 1,
              basePrice: 500,
              components: [
                {
                  id: 'a',
                  productId: 'a',
                  productVariantId: null,
                  quantity: 1,
                  product: { name: 'A' },
                  productVariant: null,
                },
                {
                  id: 'b',
                  productId: 'b',
                  productVariantId: null,
                  quantity: 2,
                  product: { name: 'B' },
                  productVariant: null,
                },
                {
                  id: 'c',
                  productId: 'c',
                  productVariantId: null,
                  quantity: 3,
                  product: { name: 'C' },
                  productVariant: null,
                },
              ],
            },
          ],
        }),
      },
      branch: {
        findMany: jest.fn().mockResolvedValue([{ id: 'branch-a', name: 'Branch A', code: 'A' }]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'a', variants: [] },
          { id: 'b', variants: [] },
          { id: 'c', variants: [] },
        ]),
      },
      branchStock: {
        findMany: jest.fn().mockResolvedValue([
          {
            branchId: 'branch-a',
            productId: 'a',
            productVariantId: null,
            stock: 90,
            reservedStock: 0,
          },
          {
            branchId: 'branch-a',
            productId: 'b',
            productVariantId: null,
            stock: 10,
            reservedStock: 0,
          },
          {
            branchId: 'branch-a',
            productId: 'c',
            productVariantId: null,
            stock: 40,
            reservedStock: 0,
          },
        ]),
      },
    };
    const service = new ComboService(db as any);

    await expect(service.availability(actor, 'combo-1', 'branch-a')).resolves.toMatchObject({
      availableCombos: 5,
      limitingComponent: expect.objectContaining({ name: 'B', capacity: 5 }),
    });
    expect(db.branchStock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ branchId: { in: ['branch-a'] } }),
      }),
    );
  });

  it('uses base and variant stock for a product with one true variant', async () => {
    const db = {
      combo: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'combo-variant-stock',
          versions: [
            {
              id: 'version-variant-stock',
              version: 1,
              basePrice: 500,
              components: [
                {
                  id: 'component-a',
                  productId: 'product-a',
                  productVariantId: 'variant-a',
                  quantity: 2,
                  product: { name: 'Product A' },
                  productVariant: { name: 'Product A', id: 'variant-a' },
                },
              ],
            },
          ],
        }),
      },
      branch: {
        findMany: jest.fn().mockResolvedValue([{ id: 'branch-a', name: 'Branch A', code: 'A' }]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-a',
            variants: [{ id: 'variant-a', conversions: null }],
          },
        ]),
      },
      branchStock: {
        findMany: jest.fn().mockResolvedValue([
          {
            branchId: 'branch-a',
            productId: 'product-a',
            productVariantId: null,
            stock: 6,
            reservedStock: 0,
          },
          {
            branchId: 'branch-a',
            productId: 'product-a',
            productVariantId: 'variant-a',
            stock: 4,
            reservedStock: 0,
          },
        ]),
      },
    };
    const service = new ComboService(db as any);

    await expect(
      service.availability(actor, 'combo-variant-stock', 'branch-a'),
    ).resolves.toMatchObject({
      onHandCombos: 5,
      availableCombos: 5,
      components: [expect.objectContaining({ stock: 10, onHandCapacity: 5, capacity: 5 })],
      branches: [expect.objectContaining({ onHandCombos: 5, availableCombos: 5 })],
    });
  });
});
