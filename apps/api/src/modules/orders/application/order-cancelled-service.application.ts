type CancelledServiceOrder = {
  id: string;
  subtotal?: number | null;
  total?: number | null;
  discount?: number | null;
  shippingFee?: number | null;
  paidAmount?: number | null;
};

type CancelledServiceOrderItem = {
  id: string;
  subtotal?: number | null;
};

type CancelledServiceOrderMutationParams = {
  order: CancelledServiceOrder;
  items: CancelledServiceOrderItem[];
  cancelledItemIds: string[];
};

export function buildCancelledServiceOrderMutation(params: CancelledServiceOrderMutationParams) {
  const cancelledIds = new Set(params.cancelledItemIds);
  const remainingItems = params.items.filter((item) => !cancelledIds.has(item.id));

  if (remainingItems.length === 0) {
    return {
      action: 'CANCEL_ORDER' as const,
      remainingItems,
      data: {
        status: 'CANCELLED' as const,
        subtotal: 0,
        total: 0,
        remainingAmount: 0,
        paymentStatus: 'UNPAID' as const,
      },
    };
  }

  const subtotal = remainingItems.reduce((sum, item) => sum + Number(item.subtotal ?? 0), 0);
  const total =
    subtotal + Number(params.order.shippingFee ?? 0) - Number(params.order.discount ?? 0);
  const remainingAmount = Math.max(0, total - Number(params.order.paidAmount ?? 0));
  const paymentStatus =
    Number(params.order.paidAmount ?? 0) <= 0
      ? 'UNPAID'
      : remainingAmount <= 0
        ? 'PAID'
        : 'PARTIAL';

  return {
    action: 'UPDATE_ORDER' as const,
    remainingItems,
    data: {
      subtotal,
      total,
      remainingAmount,
      paymentStatus,
    },
  };
}
