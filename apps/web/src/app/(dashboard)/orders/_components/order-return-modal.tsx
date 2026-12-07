'use client';

import { useState, useEffect } from 'react';
import { Loader2, ArrowLeftRight, CornerUpLeft, Info, Trash2 } from 'lucide-react';
import type {
  CreateReturnRequestPayload,
  ExchangeOrderItemPayload,
  ReturnItemPayload,
} from '@/lib/api/order.api';
import type { PaymentMethod } from '@/lib/api/settings.api';
import { PosProductSearch } from '@/app/(dashboard)/pos/components/PosProductSearch';
import { buildProductCartItem } from '@/app/(dashboard)/_shared/cart/cart.builders';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

interface OrderReturnModalProps {
  open: boolean;
  onClose: () => void;
  order: any;
  onConfirm: (payload: CreateReturnRequestPayload) => void;
  isLoading?: boolean;
  paymentMethods?: PaymentMethod[];
}

interface ItemState {
  selected: boolean;
  qty: number;
  action: 'EXCHANGE' | 'RETURN';
}

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Tiền mặt' },
  { value: 'BANK', label: 'Chuyển khoản' },
];

function getReturnableQuantity(item: any) {
  return Math.max(0, Number(item?.returnAvailability?.returnableQuantity ?? item?.quantity ?? 0));
}

function getVariantLabel(item: any) {
  const raw =
    item?.variantName ??
    item?.variantLabel ??
    item?.productVariant?.variantLabel ??
    item?.productVariant?.name;
  const label = typeof raw === 'string' ? raw.trim() : '';
  const description = typeof item?.description === 'string' ? item.description.trim() : '';
  return label && label !== description ? label : '';
}

function getUnitLabel(item: any) {
  const raw = item?.unitLabel ?? item?.unit ?? item?.productVariant?.unitLabel;
  return typeof raw === 'string' ? raw.trim() : '';
}

function getItemMetaParts(item: any) {
  return [item?.sku, getVariantLabel(item), getUnitLabel(item)].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
}

export function OrderReturnModal({
  open,
  onClose,
  order,
  onConfirm,
  isLoading,
  paymentMethods = [],
}: OrderReturnModalProps) {
  const allItems: any[] = order?.items ?? [];
  const items: any[] = allItems.filter(
    (item: any) =>
      (item.type === 'product' || item.type === 'combo' || item.comboId) &&
      getReturnableQuantity(item) > 0,
  );

  const initStates = () =>
    Object.fromEntries(
      items.map((item: any) => [
        item.id,
        { selected: false, qty: getReturnableQuantity(item), action: 'RETURN' as const },
      ]),
    );

  const [itemStates, setItemStates] = useState<Record<string, ItemState>>(initStates);
  const [globalReason, setGlobalReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [refundPaymentAccountId, setRefundPaymentAccountId] = useState('');
  const [refundSettlementAction, setRefundSettlementAction] = useState<'EXPENSE' | 'KEEP_CREDIT'>(
    'EXPENSE',
  );
  const [exchangeItems, setExchangeItems] = useState<any[]>([]);

  useEffect(() => {
    if (open) {
      setItemStates(initStates());
      setGlobalReason('');
      setRefundAmount('');
      setRefundMethod('CASH');
      setRefundPaymentAccountId('');
      setRefundSettlementAction('EXPENSE');
      setExchangeItems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const selectedItems = items.filter((item) => itemStates[item.id]?.selected);
  const hasExchange = selectedItems.some((item) => itemStates[item.id]?.action === 'EXCHANGE');
  const hasReturn = selectedItems.some((item) => itemStates[item.id]?.action === 'RETURN');

  const exchangeCredit = selectedItems
    .filter((item) => itemStates[item.id]?.action === 'EXCHANGE')
    .reduce((sum, item) => {
      const state = itemStates[item.id]!;
      const effectiveUnitPrice = item.unitPrice - (item.discountItem ?? 0) / item.quantity;
      return sum + Math.max(0, effectiveUnitPrice * (state.qty || 1));
    }, 0);

  const returnRefund = selectedItems
    .filter((item) => itemStates[item.id]?.action === 'RETURN')
    .reduce((sum, item) => {
      const state = itemStates[item.id]!;
      const effectiveUnitPrice = item.unitPrice - (item.discountItem ?? 0) / item.quantity;
      return sum + Math.max(0, effectiveUnitPrice * (state.qty || 1));
    }, 0);

  const calculatedCredit = exchangeCredit + returnRefund;
  const exchangeOrderSubtotal = exchangeItems.reduce(
    (sum, item) =>
      sum +
      Number(item.unitPrice || 0) * Number(item.quantity || 0) -
      Number(item.discountItem || 0),
    0,
  );
  const exchangeRemaining = Math.max(0, exchangeOrderSubtotal - exchangeCredit);
  const exchangeSurplus = Math.max(0, exchangeCredit - exchangeOrderSubtotal);
  const requestedReturnRefund = hasReturn ? Number(refundAmount) || returnRefund : 0;
  const totalRefundDue = requestedReturnRefund + exchangeSurplus;
  const hasRefundDue = totalRefundDue > 0;
  const refundPaymentOptions = paymentMethods.filter(
    (method) =>
      method.isActive !== false && ['CASH', 'BANK', 'CARD', 'EWALLET'].includes(method.type),
  );
  const selectedRefundPaymentMethod =
    refundPaymentOptions.find((method) => method.id === refundPaymentAccountId) ?? null;
  const effectiveRefundMethod = selectedRefundPaymentMethod?.type ?? refundMethod;

  const fmt = (n: number) => n.toLocaleString('vi-VN');

  function toggleItem(id: string) {
    setItemStates((prev) => ({
      ...prev,
      [id]: { ...prev[id]!, selected: !prev[id]!.selected },
    }));
  }

  function updateItem(id: string, patch: Partial<ItemState>) {
    setItemStates((prev) => ({
      ...prev,
      [id]: { ...prev[id]!, ...patch },
    }));
  }

  function mergeExchangeItem(item: any) {
    const cartItem = buildProductCartItem(item);
    setExchangeItems((current) => {
      const existingIndex = current.findIndex((entry) => entry.id === cartItem.id);
      if (existingIndex >= 0) {
        const nextItems = [...current];
        nextItems[existingIndex] = {
          ...nextItems[existingIndex],
          quantity: Number(nextItems[existingIndex].quantity || 0) + 1,
        };
        return nextItems;
      }
      return [...current, cartItem];
    });
  }

  function updateExchangeItem(index: number, patch: Record<string, number>) {
    setExchangeItems((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    );
  }

  function removeExchangeItem(index: number) {
    setExchangeItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  function handleConfirm() {
    if (selectedItems.length === 0) return;

    const returnItems: ReturnItemPayload[] = selectedItems.map((item) => {
      const state = itemStates[item.id]!;
      const returnableQuantity = getReturnableQuantity(item);
      return {
        orderItemId: item.id,
        quantity: Math.min(state.qty, returnableQuantity),
        action: state.action,
      };
    });

    const allSameAction = selectedItems.every(
      (item) => itemStates[item.id]?.action === itemStates[selectedItems[0]!.id]?.action,
    );
    const isFullReturn =
      allSameAction &&
      selectedItems.length === items.length &&
      selectedItems.every((item) => itemStates[item.id]?.qty >= getReturnableQuantity(item));

    const payload: CreateReturnRequestPayload = {
      type: isFullReturn ? 'FULL' : 'PARTIAL',
      reason: globalReason.trim() || undefined,
      refundAmount: hasReturn ? Number(refundAmount) || returnRefund : undefined,
      refundMethod: hasRefundDue ? effectiveRefundMethod : undefined,
      refundPaymentAccountId: hasRefundDue
        ? (selectedRefundPaymentMethod?.id ?? undefined)
        : undefined,
      refundPaymentAccountLabel: hasRefundDue
        ? (selectedRefundPaymentMethod?.name ?? undefined)
        : undefined,
      refundSettlementAction: hasRefundDue ? refundSettlementAction : undefined,
      items: returnItems,
      exchangeItems:
        hasExchange && exchangeItems.length > 0
          ? exchangeItems.map(
              (item): ExchangeOrderItemPayload => ({
                productId: item.productId,
                productVariantId: item.productVariantId,
                sku: item.sku,
                description: item.description,
                quantity: Number(item.quantity) || 1,
                unitPrice: Number(item.unitPrice) || 0,
                discountItem: Number(item.discountItem) || 0,
                vatRate: Number(item.vatRate) || 0,
                type: 'product',
                isTemp: item.isTemp ?? false,
                tempLabel: item.tempLabel,
              }),
            )
          : undefined,
    };

    onConfirm(payload);
  }

  return (
    <AppDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isLoading) onClose();
      }}
      title={`Đổi/Trả hàng — #${order?.orderNumber ?? ''}`}
      icon={
        <div className="bg-amber-500/12 flex h-9 w-9 items-center justify-center rounded-xl text-amber-600 dark:text-amber-400">
          <ArrowLeftRight size={18} />
        </div>
      }
      maxWidth="3xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className={uiButtonSecondaryClass}
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedItems.length === 0 || isLoading}
            className="shadow-xs inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isLoading ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <ArrowLeftRight size={15} />
            )}
            {hasExchange
              ? `Đổi hàng (${selectedItems.length} sp)`
              : `Trả hàng (${selectedItems.length} sp)`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Item list */}
        <div>
          <p className="text-foreground-muted mb-2 text-[11.5px] font-semibold uppercase tracking-wider">
            Chọn sản phẩm cần đổi/trả
          </p>
          <div className="border-border overflow-hidden rounded-xl border">
            {items.map((item: any, idx: number) => {
              const state = itemStates[item.id] ?? {
                selected: false,
                qty: getReturnableQuantity(item),
                action: 'RETURN' as const,
              };
              const variantLabel = getVariantLabel(item);
              const unitLabel = getUnitLabel(item);
              return (
                <div
                  key={item.id}
                  className={`px-3.5 py-2.5 transition-colors ${idx > 0 ? 'border-border border-t' : ''} ${
                    state.selected ? 'bg-amber-500/8' : 'hover:bg-background-base'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 accent-amber-600"
                      checked={state.selected}
                      onChange={() => toggleItem(item.id)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-foreground-base truncate text-[13.5px] font-medium">
                          {item.description}
                        </span>
                        {variantLabel ? (
                          <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                            {variantLabel}
                          </span>
                        ) : null}
                        {unitLabel ? (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            {unitLabel}
                          </span>
                        ) : null}
                        {item.sku ? (
                          <span className="text-foreground-muted text-[11.5px]">{item.sku}</span>
                        ) : null}
                        <span className="text-foreground-muted ml-auto whitespace-nowrap text-[12px] tabular-nums">
                          SL: {item.quantity} • {fmt(item.unitPrice)}đ
                        </span>
                      </div>

                      {state.selected ? (
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <div>
                            <label className="text-foreground-muted text-[11.5px]">
                              Số lượng trả
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={getReturnableQuantity(item)}
                              value={state.qty}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                updateItem(item.id, {
                                  qty: Math.min(
                                    Number(e.target.value),
                                    getReturnableQuantity(item),
                                  ),
                                })
                              }
                              className={`${uiInputClass} mt-1 h-8 px-2 text-[13px]`}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="text-foreground-muted text-[11.5px]">Hành động</label>
                            <div className="mt-1 flex gap-2">
                              <button
                                type="button"
                                onClick={() => updateItem(item.id, { action: 'RETURN' })}
                                className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border text-[12px] transition-colors ${
                                  state.action === 'RETURN'
                                    ? 'bg-rose-500/12 border-rose-500/45 font-semibold text-rose-600 dark:text-rose-400'
                                    : 'border-border text-foreground-muted hover:bg-background-tertiary'
                                }`}
                              >
                                <CornerUpLeft size={12} />
                                Trả hàng
                              </button>
                              <button
                                type="button"
                                onClick={() => updateItem(item.id, { action: 'EXCHANGE' })}
                                className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border text-[12px] transition-colors ${
                                  state.action === 'EXCHANGE'
                                    ? 'bg-sky-500/12 border-sky-500/45 font-semibold text-sky-600 dark:text-sky-400'
                                    : 'border-border text-foreground-muted hover:bg-background-tertiary'
                                }`}
                              >
                                <ArrowLeftRight size={12} />
                                Đổi hàng
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Credit preview */}
        {selectedItems.length > 0 ? (
          <div className="space-y-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3">
            {hasExchange ? (
              <div className="flex justify-between text-[13px]">
                <span className="font-semibold text-sky-600 dark:text-sky-400">
                  Credit đổi hàng (đơn mới)
                </span>
                <span className="font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {fmt(exchangeCredit)}đ
                </span>
              </div>
            ) : null}
            {hasReturn ? (
              <div className="flex justify-between text-[13px]">
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  Hoàn tiền trả hàng
                </span>
                <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {fmt(returnRefund)}đ
                </span>
              </div>
            ) : null}
            {hasExchange && hasReturn ? (
              <div className="flex justify-between border-t border-amber-500/20 pt-1.5 text-[13px]">
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  Tổng credit
                </span>
                <span className="font-bold tabular-nums text-amber-700 dark:text-amber-300">
                  {fmt(calculatedCredit)}đ
                </span>
              </div>
            ) : null}
            {hasReturn ? (
              <p className="flex items-center gap-1 text-[12px] text-rose-600 dark:text-rose-400">
                <Info size={12} className="shrink-0" />
                Cần hoàn {fmt(returnRefund)}đ cho khách.
              </p>
            ) : null}
          </div>
        ) : null}

        {hasExchange ? (
          <div className="space-y-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.05] px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11.5px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                Sản phẩm đổi mới
              </p>
              <span className="text-foreground-muted text-[12px] font-semibold">
                {exchangeItems.length} dòng
              </span>
            </div>

            <PosProductSearch
              onSelect={mergeExchangeItem}
              branchId={order?.branchId}
              cartItems={exchangeItems}
              outOfStockHidden
              resultsVariant="order"
              inputClassName="bg-input border border-input-border focus-within:border-sky-500/70"
              panelClassName="absolute top-full left-0 right-0 z-[60] mt-1 max-h-[360px] overflow-y-auto rounded-xl border border-border bg-background-secondary shadow-xl lg:w-[500px] lg:right-auto"
            />

            {exchangeItems.length > 0 ? (
              <div className="border-border bg-background-secondary overflow-hidden rounded-lg border">
                {exchangeItems.map((item, index) => (
                  <div
                    key={item.id}
                    className={`grid grid-cols-1 items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_72px_96px_96px_32px] ${
                      index > 0 ? 'border-border border-t' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-foreground-base truncate text-[13px] font-semibold">
                        {item.description}
                      </div>
                      <div className="text-foreground-muted mt-0.5 flex flex-wrap items-center gap-1 text-[11px]">
                        {getItemMetaParts(item).length > 0 ? (
                          getItemMetaParts(item).map((part, partIndex) => (
                            <span
                              key={`${part}-${partIndex}`}
                              className="bg-background-tertiary rounded px-1.5 py-0.5"
                            >
                              {part}
                            </span>
                          ))
                        ) : (
                          <span>Không có SKU</span>
                        )}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(event) =>
                        updateExchangeItem(index, {
                          quantity: Math.max(1, Number(event.target.value) || 1),
                        })
                      }
                      className={`${uiInputClass} h-8 px-2 text-[13px]`}
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(event) =>
                        updateExchangeItem(index, {
                          unitPrice: Math.max(0, Number(event.target.value) || 0),
                        })
                      }
                      className={`${uiInputClass} h-8 px-2 text-[13px]`}
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.discountItem ?? 0}
                      onChange={(event) =>
                        updateExchangeItem(index, {
                          discountItem: Math.max(0, Number(event.target.value) || 0),
                        })
                      }
                      className={`${uiInputClass} h-8 px-2 text-[13px]`}
                    />
                    <button
                      type="button"
                      onClick={() => removeExchangeItem(index)}
                      className="border-border text-foreground-muted flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600"
                      title="Xóa"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="bg-background-secondary space-y-1.5 rounded-lg border border-sky-500/20 px-3 py-2 text-[13px]">
              <div className="flex justify-between">
                <span className="text-foreground-muted">Credit đổi hàng</span>
                <span className="font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                  {fmt(exchangeCredit)}đ
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-foreground-muted">Giá trị hàng đổi mới</span>
                <span className="text-foreground-base font-semibold tabular-nums">
                  {fmt(exchangeOrderSubtotal)}đ
                </span>
              </div>
              <div className="border-border flex justify-between border-t pt-1.5">
                <span className="text-foreground-base font-semibold">
                  {exchangeRemaining > 0 ? 'Còn phải thu' : 'Dư credit'}
                </span>
                <span
                  className={`font-bold tabular-nums ${
                    exchangeRemaining > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {fmt(exchangeRemaining > 0 ? exchangeRemaining : exchangeSurplus)}đ
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {/* Hoàn tiền section */}
        {hasRefundDue ? (
          <div className="border-border bg-background-base space-y-3 rounded-xl border px-4 py-3">
            <p className="text-foreground-muted text-[11.5px] font-semibold uppercase tracking-wider">
              Thông tin hoàn tiền
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {hasReturn ? (
                <div>
                  <label className="text-foreground-muted text-[12px]">
                    Số tiền hoàn (để trống = tự tính)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={String(Math.round(returnRefund))}
                    value={refundAmount}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setRefundAmount(e.target.value)
                    }
                    className={`${uiInputClass} mt-1 h-8 px-2.5 text-[13px]`}
                  />
                </div>
              ) : null}
              <div>
                <label className="text-foreground-muted text-[12px]">Số tiền cần xử lý</label>
                <div className="border-border bg-background-secondary mt-1 flex h-8 items-center rounded-lg border px-2.5 text-[13.5px] font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {fmt(totalRefundDue)}đ
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setRefundSettlementAction('EXPENSE')}
                className={`rounded-lg border px-3 py-2 text-left text-[12px] transition-colors ${
                  refundSettlementAction === 'EXPENSE'
                    ? 'border-rose-500/45 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'border-border bg-background-secondary text-foreground-muted hover:bg-background-tertiary'
                }`}
              >
                <span className="block font-semibold">Tạo phiếu chi hoàn khách</span>
                <span className="mt-0.5 block opacity-80">Ghi nhận chi tiền thực tế.</span>
              </button>
              <button
                type="button"
                onClick={() => setRefundSettlementAction('KEEP_CREDIT')}
                className={`rounded-lg border px-3 py-2 text-left text-[12px] transition-colors ${
                  refundSettlementAction === 'KEEP_CREDIT'
                    ? 'border-sky-500/45 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                    : 'border-border bg-background-secondary text-foreground-muted hover:bg-background-tertiary'
                }`}
              >
                <span className="block font-semibold">Bù trừ công nợ sau</span>
                <span className="mt-0.5 block opacity-80">Giảm công nợ khách hàng.</span>
              </button>
            </div>

            {refundSettlementAction === 'EXPENSE' ? (
              <div>
                <label className="text-foreground-muted text-[12px]">Quỹ/Tài khoản chi</label>
                {refundPaymentOptions.length > 0 ? (
                  <select
                    value={refundPaymentAccountId}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                      setRefundPaymentAccountId(e.target.value)
                    }
                    className={`${uiSelectClass} mt-1 h-8 px-2.5 text-[13px]`}
                  >
                    <option value="">Tiền mặt</option>
                    {refundPaymentOptions.map((method) => (
                      <option key={method.id} value={method.id}>
                        {method.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={refundMethod}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                      setRefundMethod(e.target.value)
                    }
                    className={`${uiSelectClass} mt-1 h-8 px-2.5 text-[13px]`}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Lý do chung */}
        <div className="space-y-1.5">
          <label className="text-foreground-secondary block text-[12.5px] font-semibold">
            Lý do đổi/trả (không bắt buộc)
          </label>
          <textarea
            value={globalReason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setGlobalReason(e.target.value)
            }
            placeholder="Khách không vừa ý, sản phẩm lỗi..."
            rows={2}
            className={`${uiTextareaClass} resize-none`}
          />
        </div>
      </div>
    </AppDialog>
  );
}
