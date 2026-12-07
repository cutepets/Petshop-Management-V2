import {
  calculateOrderEarnedLoyaltyPoints,
  calculateReturnLoyaltyPointsToRevoke,
  clampPointDecrement,
} from './order-loyalty.application.js';

describe('order loyalty calculations', () => {
  it('calculates points per order and drops leftover spend', () => {
    expect(
      calculateOrderEarnedLoyaltyPoints({
        total: 19_999,
        config: { spendPerPoint: 10_000 },
      }),
    ).toBe(1);
  });

  it('excludes discounted and promoted items when configured', () => {
    expect(
      calculateOrderEarnedLoyaltyPoints({
        total: 150_000,
        config: { spendPerPoint: 10_000, excludeDiscountedItems: true },
        items: [
          { subtotal: 50_000, discountItem: 0 },
          { subtotal: 50_000, discountItem: 5_000 },
          { subtotal: 50_000, promotionDiscount: 10_000 },
        ],
      }),
    ).toBe(5);
  });

  it('revokes points from returned value using the same per-order threshold', () => {
    expect(
      calculateReturnLoyaltyPointsToRevoke({
        returnedAmount: 29_999,
        config: { spendPerPoint: 10_000 },
      }),
    ).toBe(2);
  });

  it('never decrements more points than the customer currently has', () => {
    expect(clampPointDecrement(-240, 10)).toBe(0);
    expect(clampPointDecrement(3, 10)).toBe(3);
  });
});
