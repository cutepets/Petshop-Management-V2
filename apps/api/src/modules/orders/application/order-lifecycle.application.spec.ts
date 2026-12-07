import { vi } from 'vitest';
import { exportCompletedOrderItems } from './order-lifecycle.application.js';

describe('exportCompletedOrderItems', () => {
  it('exports each fixed Combo component using its snapshot quantity', async () => {
    const tx = {
      orderItemComponent: {
        update: vi.fn(),
      },
      orderItem: {
        update: vi.fn(),
      },
    };
    const deductProductBranchStock = vi.fn().mockResolvedValue(undefined);

    const exported = await exportCompletedOrderItems(
      tx as any,
      {
        items: [
          {
            id: 'order-item-1',
            type: 'combo',
            comboId: 'combo-1',
            description: 'Gói A/B/C',
            comboComponents: [
              {
                id: 'snapshot-a',
                productId: 'product-a',
                productVariantId: null,
                quantity: 5,
                stockExportedAt: null,
              },
              {
                id: 'snapshot-b',
                productId: 'product-b',
                productVariantId: null,
                quantity: 10,
                stockExportedAt: null,
              },
              {
                id: 'snapshot-c',
                productId: 'product-c',
                productVariantId: null,
                quantity: 15,
                stockExportedAt: null,
              },
            ],
          },
        ],
        branchId: 'branch-1',
        orderId: 'order-1',
        orderNumber: 'DH-1',
        staffId: 'staff-1',
        exportedAt: new Date('2026-09-20T10:00:00.000Z'),
      },
      { deductProductBranchStock },
    );

    expect(deductProductBranchStock.mock.calls.map(([, payload]) => payload.quantity)).toEqual([
      5, 10, 15,
    ]);
    expect(tx.orderItemComponent.update).toHaveBeenCalledTimes(3);
    expect(tx.orderItem.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'order-item-1' } }),
    );
    expect(exported).toHaveLength(1);
  });
});
