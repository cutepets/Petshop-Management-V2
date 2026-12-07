import { vi } from 'vitest';
import { OrderItemService } from './order-item.service.js';

describe('OrderItemService Combo snapshots', () => {
  it('normalizes a legacy product-shaped combo before product validation', async () => {
    const tx = {
      product: { findMany: vi.fn().mockResolvedValue([]) },
      productVariant: { findMany: vi.fn().mockResolvedValue([]) },
      service: { findMany: vi.fn().mockResolvedValue([]) },
      serviceVariant: { findMany: vi.fn().mockResolvedValue([]) },
      combo: { findMany: vi.fn().mockResolvedValue([{ id: 'combo-1' }]) },
      comboVersion: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 'version-1', comboId: 'combo-1', version: 1, components: [] }]),
      },
    };

    const [normalized] = await new OrderItemService().validateAndNormalizeCreateItems(
      tx as any,
      [
        {
          type: 'product',
          comboId: 'combo-1',
          comboVersionId: 'version-1',
          quantity: 1,
          description: 'Combo A',
        },
      ] as any,
    );

    expect(normalized).toEqual(
      expect.objectContaining({ type: 'combo', comboId: 'combo-1', comboVersionId: 'version-1' }),
    );
    expect(normalized).not.toHaveProperty('productId');
  });

  it('snapshots fixed component quantities per Combo line', async () => {
    const createMany = vi.fn();
    const tx = {
      comboVersion: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'version-1',
            components: [
              {
                productId: 'product-a',
                productVariantId: null,
                quantity: 1,
                product: { name: 'A', sku: 'A', unit: 'cai', costPrice: 10 },
                productVariant: null,
              },
              {
                productId: 'product-b',
                productVariantId: null,
                quantity: 2,
                product: { name: 'B', sku: 'B', unit: 'cai', costPrice: 20 },
                productVariant: null,
              },
              {
                productId: 'product-c',
                productVariantId: null,
                quantity: 3,
                product: { name: 'C', sku: 'C', unit: 'cai', costPrice: 30 },
                productVariant: null,
              },
            ],
          },
        ]),
      },
      orderItemComponent: { createMany },
    };

    await new OrderItemService().createComboItemComponents(
      tx as any,
      [{ id: 'order-item-1' }],
      [{ type: 'combo', comboId: 'combo-1', comboVersionId: 'version-1', quantity: 5 }],
    );

    expect(createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ productId: 'product-a', quantityPerCombo: 1, quantity: 5 }),
        expect.objectContaining({ productId: 'product-b', quantityPerCombo: 2, quantity: 10 }),
        expect.objectContaining({ productId: 'product-c', quantityPerCombo: 3, quantity: 15 }),
      ]),
    });
  });
});
