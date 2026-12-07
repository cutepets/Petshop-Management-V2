export function normalizeMoneyAmount(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

export function moneyAmountToInputString(value: number) {
  const normalized = normalizeMoneyAmount(value);
  return normalized > 0 ? String(normalized) : '';
}
