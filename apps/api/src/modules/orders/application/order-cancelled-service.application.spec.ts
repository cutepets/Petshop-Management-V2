import {
  buildCancelledServiceOrderMutation,
} from './order-cancelled-service.application';

describe('buildCancelledServiceOrderMutation', () => {
  it('cancels the order and clears totals when the cancelled service is the only item', () => {
    const mutation = buildCancelledServiceOrderMutation({
      order: {
        id: 'order-1',
        subtotal: 160_000,
        total: 160_000,
        paidAmount: 0,
        discount: 0,
        shippingFee: 0,
      },
      items: [
        { id: 'item-spa', subtotal: 160_000 },
      ],
      cancelledItemIds: ['item-spa'],
    });

    expect(mutation).toEqual({
      action: 'CANCEL_ORDER',
      remainingItems: [],
      data: {
        status: 'CANCELLED',
        subtotal: 0,
        total: 0,
        remainingAmount: 0,
        paymentStatus: 'UNPAID',
      },
    });
  });

  it('removes the cancelled service from totals when other items remain', () => {
    const mutation = buildCancelledServiceOrderMutation({
      order: {
        id: 'order-1',
        subtotal: 235_000,
        total: 225_000,
        paidAmount: 100_000,
        discount: 10_000,
        shippingFee: 0,
      },
      items: [
        { id: 'item-hotel', subtotal: 35_000 },
        { id: 'item-spa', subtotal: 160_000 },
        { id: 'item-extra', subtotal: 40_000 },
      ],
      cancelledItemIds: ['item-spa'],
    });

    expect(mutation).toEqual({
      action: 'UPDATE_ORDER',
      remainingItems: [
        { id: 'item-hotel', subtotal: 35_000 },
        { id: 'item-extra', subtotal: 40_000 },
      ],
      data: {
        subtotal: 75_000,
        total: 65_000,
        remainingAmount: 0,
        paymentStatus: 'PAID',
      },
    });
  });
});
