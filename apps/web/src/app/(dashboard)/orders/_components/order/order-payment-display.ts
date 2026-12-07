export type OrderPaymentLike = {
  method?: string | null;
  amount?: number | null;
  paymentAccountId?: string | null;
  paymentAccountLabel?: string | null;
  servicePrepaymentId?: string | null;
};

export type ServicePrepaymentTransactionLike = {
  paymentMethod?: string | null;
  paymentAccountLabel?: string | null;
};

export type ServicePrepaymentLike = {
  id?: string | null;
  code?: string | null;
  transactions?: ServicePrepaymentTransactionLike[] | null;
};

function isVoucherLikePaymentLabel(label?: string | null) {
  const raw = String(label ?? '').trim();
  if (!raw) return false;

  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return (
    /^hc\d{4,}$/i.test(raw) ||
    /^(pt|pc)[-_ ]?\d{3,}$/i.test(raw) ||
    normalized.includes('phieu coc') ||
    normalized.includes('phiếu thu') ||
    normalized.includes('ma phieu') ||
    normalized.includes('voucher')
  );
}

export function getOrderPaymentMethodLabel(value?: string | null) {
  switch (
    String(value ?? '')
      .trim()
      .toUpperCase()
  ) {
    case 'CASH':
      return 'Tiền Mặt';
    case 'BANK':
      return 'Chuyển khoản';
    case 'CARD':
      return 'Thẻ';
    case 'EWALLET':
      return 'Ví điện tử';
    case 'MIXED':
      return 'Kết hợp';
    case 'ORDER_CREDIT':
      return 'Đổi hàng';
    case 'POINTS':
      return 'Điểm tích lũy';
    case 'PREPAYMENT':
      return 'Đặt cọc';
    default:
      return String(value ?? '').trim() || '—';
  }
}

function getSafeFallbackLabel(label?: string | null) {
  const normalized = String(label ?? '').trim();
  if (!normalized || isVoucherLikePaymentLabel(normalized)) return null;
  return normalized;
}

function getPrepaymentSourceTransaction(
  payment: OrderPaymentLike,
  servicePrepayments: ServicePrepaymentLike[] = [],
) {
  const servicePrepaymentId = String(payment.servicePrepaymentId ?? '').trim();
  if (!servicePrepaymentId) return null;

  const matchedPrepayment = servicePrepayments.find((item) => item?.id === servicePrepaymentId);
  if (!matchedPrepayment) return null;

  return (
    matchedPrepayment.transactions?.find(
      (transaction) =>
        Boolean(transaction?.paymentMethod) || Boolean(transaction?.paymentAccountLabel),
    ) ?? null
  );
}

export function resolveOrderPaymentDisplay(
  payment: OrderPaymentLike,
  servicePrepayments: ServicePrepaymentLike[] = [],
) {
  const method = String(payment.method ?? '')
    .trim()
    .toUpperCase();
  if (method === 'ORDER_CREDIT') {
    return {
      method,
      label: getOrderPaymentMethodLabel(method),
    };
  }

  const prepaymentSource =
    method === 'PREPAYMENT' ? getPrepaymentSourceTransaction(payment, servicePrepayments) : null;
  const resolvedMethod = String(prepaymentSource?.paymentMethod ?? method)
    .trim()
    .toUpperCase();
  const fallbackLabel = getSafeFallbackLabel(
    prepaymentSource?.paymentAccountLabel ?? payment.paymentAccountLabel,
  );

  return {
    method: resolvedMethod || method || 'UNKNOWN',
    label: fallbackLabel || getOrderPaymentMethodLabel(resolvedMethod || method),
  };
}

export function buildOrderPaymentBadges(order: {
  payments?: OrderPaymentLike[] | null;
  paymentMethod?: string | null;
  servicePrepayments?: ServicePrepaymentLike[] | null;
}) {
  const payments = Array.isArray(order?.payments) ? order.payments : [];
  const servicePrepayments = Array.isArray(order?.servicePrepayments)
    ? order.servicePrepayments
    : [];

  const paymentBadges = Array.from(
    new Map(
      payments
        .filter(
          (payment) =>
            Number((payment as any)?.amount ?? 0) > 0 ||
            payment?.method ||
            payment?.paymentAccountLabel,
        )
        .map((payment) => {
          const display = resolveOrderPaymentDisplay(payment, servicePrepayments);
          if (!display.label || display.label === '—') return null;
          return [`${display.method}:${display.label}`, display];
        })
        .filter(Boolean) as Array<[string, { label: string; method: string }]>,
    ).values(),
  );

  if (paymentBadges.length > 0) {
    return paymentBadges;
  }

  const legacyPaymentMethod = String(order?.paymentMethod ?? '').trim();
  if (legacyPaymentMethod) {
    return [
      { label: getOrderPaymentMethodLabel(legacyPaymentMethod), method: legacyPaymentMethod },
    ];
  }

  return [];
}
