const toFiniteNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function clampDiscountAmount(discount: unknown, baseAmount: unknown) {
  const safeBaseAmount = Math.max(0, toFiniteNumber(baseAmount));
  const safeDiscount = Math.max(0, toFiniteNumber(discount));
  return Math.min(safeDiscount, safeBaseAmount);
}

export function calculateDiscountPercent(discount: unknown, baseAmount: unknown) {
  const safeBaseAmount = Math.max(0, toFiniteNumber(baseAmount));
  if (safeBaseAmount <= 0) return 0;

  const safeDiscount = clampDiscountAmount(discount, safeBaseAmount);
  return Math.round((safeDiscount / safeBaseAmount) * 100);
}

export function discountAmountFromPercent(percent: unknown, baseAmount: unknown) {
  const safeBaseAmount = Math.max(0, toFiniteNumber(baseAmount));
  if (safeBaseAmount <= 0) return 0;

  const safePercent = Math.min(100, Math.max(0, toFiniteNumber(percent)));
  return clampDiscountAmount(Math.round(safeBaseAmount * (safePercent / 100)), safeBaseAmount);
}
