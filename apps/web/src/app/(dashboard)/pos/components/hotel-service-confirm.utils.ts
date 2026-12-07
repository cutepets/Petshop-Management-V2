export function parseHotelDepositMoneyInput(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

export function formatHotelDepositMoneyInput(value: string) {
  const parsed = parseHotelDepositMoneyInput(value);
  return new Intl.NumberFormat('vi-VN').format(parsed);
}

type HotelDepositValidationInput = {
  checkedInAt: string;
  depositAmountInput: string;
  paymentMethodId: string;
};

export function getHotelDepositValidationError({
  checkedInAt,
  depositAmountInput,
  paymentMethodId,
}: HotelDepositValidationInput) {
  if (!checkedInAt) {
    return 'Cần chọn thời gian check-in hợp lệ.';
  }

  const depositAmount = parseHotelDepositMoneyInput(depositAmountInput);
  if (depositAmount < 0) {
    return 'Tiền cọc không được âm.';
  }

  if (depositAmount > 0 && !paymentMethodId) {
    return 'Cần chọn hình thức cọc.';
  }

  return null;
}
