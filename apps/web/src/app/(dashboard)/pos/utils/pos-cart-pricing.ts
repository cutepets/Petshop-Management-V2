const toFiniteNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export function clampPosUnitDiscount(discount: unknown, unitPrice: unknown) {
  const safeUnitPrice = Math.max(0, toFiniteNumber(unitPrice));
  const safeDiscount = Math.max(0, toFiniteNumber(discount));
  return Math.min(safeDiscount, safeUnitPrice);
}

export function calculatePosLineTotal(unitPrice: unknown, quantity: unknown, discount: unknown) {
  const safeUnitPrice = Math.max(0, toFiniteNumber(unitPrice));
  const safeQuantity = Math.max(0, toFiniteNumber(quantity));
  const safeDiscount = clampPosUnitDiscount(discount, safeUnitPrice);
  return Math.max(0, (safeUnitPrice - safeDiscount) * safeQuantity);
}

export function clampPosOrderDiscount(
  discount: unknown,
  subtotal: unknown,
  shippingFee: unknown = 0,
) {
  const safeSubtotal = Math.max(0, toFiniteNumber(subtotal));
  const safeShippingFee = Math.max(0, toFiniteNumber(shippingFee));
  const safeDiscount = Math.max(0, toFiniteNumber(discount));
  return Math.min(safeDiscount, safeSubtotal + safeShippingFee);
}

export function isTempPosCartItem(
  item:
    | {
        isTemp?: boolean;
        isTempItem?: boolean;
        type?: string;
        productId?: string;
        productVariantId?: string;
      }
    | null
    | undefined,
) {
  if (!item) return false;
  if (item.isTemp || item.isTempItem) return true;
  return item.type === 'product' && !item.productId && !item.productVariantId;
}
