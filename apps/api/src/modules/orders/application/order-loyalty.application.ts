export type LoyaltyOrderItem = {
  subtotal?: number | null;
  unitPrice?: number | null;
  quantity?: number | null;
  discountItem?: number | null;
  promotionDiscount?: number | null;
  promotionRedemptionId?: string | null;
  promotionSnapshot?: unknown;
  isPromotionGift?: boolean | null;
};

export type LoyaltyConfig = {
  spendPerPoint?: number | null;
  excludeDiscountedItems?: boolean | null;
};

export function resolveLoyaltySpendPerPoint(value: unknown) {
  const normalized = Number(value);
  return Number.isFinite(normalized) && normalized > 0 ? normalized : 1000;
}

export function isDiscountedOrPromotedItem(item: LoyaltyOrderItem) {
  return (
    Number(item.discountItem ?? 0) > 0 ||
    Number(item.promotionDiscount ?? 0) > 0 ||
    Boolean(item.promotionRedemptionId) ||
    Boolean(item.promotionSnapshot) ||
    item.isPromotionGift === true
  );
}

export function getLoyaltyEligibleAmount(
  items: LoyaltyOrderItem[] | undefined,
  fallbackTotal: number,
  config: LoyaltyConfig,
) {
  const total = Math.max(0, Number(fallbackTotal ?? 0));
  if (!config.excludeDiscountedItems || !items || items.length === 0) return total;

  return items.reduce((sum, item) => {
    if (isDiscountedOrPromotedItem(item)) return sum;
    const subtotal =
      item.subtotal ??
      Number(item.unitPrice ?? 0) * Number(item.quantity ?? 0) - Number(item.discountItem ?? 0);
    return sum + Math.max(0, Number(subtotal ?? 0));
  }, 0);
}

export function calculateEarnedLoyaltyPoints(
  amount: number,
  config: Pick<LoyaltyConfig, 'spendPerPoint'>,
) {
  const spendPerPoint = resolveLoyaltySpendPerPoint(config.spendPerPoint);
  return Math.max(0, Math.floor(Math.max(0, Number(amount ?? 0)) / spendPerPoint));
}

export function calculateOrderEarnedLoyaltyPoints(params: {
  total: number;
  items?: LoyaltyOrderItem[];
  config: LoyaltyConfig;
}) {
  const eligibleAmount = getLoyaltyEligibleAmount(params.items, params.total, params.config);
  return calculateEarnedLoyaltyPoints(eligibleAmount, params.config);
}

export function calculateReturnLoyaltyPointsToRevoke(params: {
  returnedAmount: number;
  config: Pick<LoyaltyConfig, 'spendPerPoint'>;
}) {
  return calculateEarnedLoyaltyPoints(params.returnedAmount, params.config);
}

export function clampPointDecrement(currentPoints: unknown, requestedDecrement: unknown) {
  return Math.min(
    Math.max(0, Number(currentPoints ?? 0)),
    Math.max(0, Number(requestedDecrement ?? 0)),
  );
}
