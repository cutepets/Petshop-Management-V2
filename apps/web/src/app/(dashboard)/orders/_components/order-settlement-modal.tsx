'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  RotateCcw,
  Smartphone,
  Star,
} from 'lucide-react';
import type { CompleteOrderPayload } from '@/lib/api/order.api';
import { settingsApi, type PaymentMethod } from '@/lib/api/settings.api';
import { filterVisiblePaymentMethods, PAYMENT_METHOD_TYPE_LABELS } from '@/lib/payment-methods';
import { cn, formatCurrency } from '@/lib/utils';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

interface OrderSettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (payload: CompleteOrderPayload) => void;
  orderNumber?: string;
  total: number;
  amountPaid: number;
  canKeepCredit: boolean;
  isPending?: boolean;
  branchId?: string | null;
}

function parseMoneyInput(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function getTypeIcon(type: PaymentMethod['type']) {
  if (type === 'CASH') return Banknote;
  if (type === 'BANK') return Landmark;
  if (type === 'EWALLET') return Smartphone;
  if (type === 'CARD') return CreditCard;
  return Star;
}

export function OrderSettlementModal({
  isOpen,
  onClose,
  onConfirm,
  orderNumber,
  total,
  amountPaid,
  canKeepCredit,
  isPending = false,
  branchId,
}: OrderSettlementModalProps) {
  const outstandingAmount = Math.max(0, total - amountPaid);
  const existingOverpaidAmount = Math.max(0, amountPaid - total);
  const settlementAmount = outstandingAmount > 0 ? outstandingAmount : total;

  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [overpaymentAction, setOverpaymentAction] = useState<
    NonNullable<CompleteOrderPayload['overpaymentAction']> | undefined
  >(undefined);
  const [refundMethodId, setRefundMethodId] = useState('');
  const [settlementNote, setSettlementNote] = useState('');

  const {
    data: paymentMethods = [],
    isError,
    error,
  } = useQuery({
    queryKey: ['settings', 'payment-methods'],
    queryFn: () => settingsApi.getPaymentMethods(),
    enabled: isOpen,
    staleTime: 30_000,
  });

  const visiblePaymentMethods = useMemo(
    () =>
      filterVisiblePaymentMethods(paymentMethods, {
        branchId,
        amount: settlementAmount,
        selectedId: selectedPaymentMethodId || refundMethodId || undefined,
      }),
    [branchId, paymentMethods, refundMethodId, selectedPaymentMethodId, settlementAmount],
  );

  const paymentOptions = useMemo(() => visiblePaymentMethods, [visiblePaymentMethods]);

  const selectedPaymentMethod =
    paymentOptions.find((method) => method.id === selectedPaymentMethodId) ?? null;
  const selectedRefundMethod =
    paymentOptions.find((method) => method.id === refundMethodId) ?? null;

  useEffect(() => {
    if (!isOpen) return;

    const preferredMethod =
      paymentOptions.find((method) => method.isDefault) ??
      paymentOptions.find((method) => method.type === 'CASH') ??
      paymentOptions[0] ??
      null;

    setSelectedPaymentMethodId(preferredMethod?.id ?? '');
    setRefundMethodId(preferredMethod?.id ?? '');
    setCashReceived(outstandingAmount > 0 ? String(outstandingAmount) : '');
    setSettlementNote('');
    setOverpaymentAction(
      existingOverpaidAmount > 0 ? (canKeepCredit ? 'KEEP_CREDIT' : 'REFUND') : undefined,
    );
  }, [canKeepCredit, existingOverpaidAmount, isOpen, outstandingAmount, paymentOptions]);

  useEffect(() => {
    if (!isOpen || outstandingAmount <= 0 || selectedPaymentMethod?.type === 'CASH') return;
    setCashReceived(String(outstandingAmount));
  }, [isOpen, outstandingAmount, selectedPaymentMethod?.type]);

  const extraPaymentAmount =
    outstandingAmount > 0
      ? selectedPaymentMethod?.type === 'CASH'
        ? parseMoneyInput(cashReceived)
        : outstandingAmount
      : 0;
  const projectedPaidAmount = amountPaid + extraPaymentAmount;
  const projectedOverpaidAmount = Math.max(0, projectedPaidAmount - total);
  const overpaidAmount =
    existingOverpaidAmount > 0 ? existingOverpaidAmount : projectedOverpaidAmount;
  const isUnderpaid = outstandingAmount > 0 && extraPaymentAmount < outstandingAmount;
  const needsOverpaymentAction = overpaidAmount > 0;
  const disableConfirm =
    isPending ||
    isUnderpaid ||
    !selectedPaymentMethod ||
    (needsOverpaymentAction && !overpaymentAction) ||
    (overpaymentAction === 'KEEP_CREDIT' && !canKeepCredit) ||
    (overpaymentAction === 'REFUND' && !selectedRefundMethod);

  const handleConfirm = () => {
    if (disableConfirm || !selectedPaymentMethod) return;

    const payload: CompleteOrderPayload = {};

    if (extraPaymentAmount > 0) {
      payload.payments = [
        {
          method: selectedPaymentMethod.type,
          amount: extraPaymentAmount,
          paymentAccountId: selectedPaymentMethod.id,
          paymentAccountLabel: selectedPaymentMethod.name,
        },
      ];
    }

    if (needsOverpaymentAction && overpaymentAction) {
      payload.overpaymentAction = overpaymentAction;
      if (overpaymentAction === 'REFUND' && selectedRefundMethod) {
        payload.refundMethod = selectedRefundMethod.type;
        payload.refundPaymentAccountId = selectedRefundMethod.id;
        payload.refundPaymentAccountLabel = selectedRefundMethod.name;
      }
    }

    if (settlementNote.trim()) {
      payload.settlementNote = settlementNote.trim();
    }

    onConfirm(payload);
  };

  const confirmLabel =
    needsOverpaymentAction && overpaymentAction === 'REFUND'
      ? 'Hoàn tất và hoàn tiền'
      : needsOverpaymentAction && overpaymentAction === 'KEEP_CREDIT'
        ? 'Hoàn tất và giữ credit'
        : outstandingAmount > 0
          ? 'Thu thêm và hoàn tất'
          : 'Hoàn tất đơn';

  const networkErrorMessage =
    (error as any)?.response?.data?.message ??
    (error as any)?.message ??
    'Không tải được cấu hình thanh toán';

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      eyebrow="Quyết toán cuối"
      title={orderNumber ? `Đơn ${orderNumber}` : 'Hoàn tất đơn hàng'}
      description="Thu đủ tiền, xử lý tiền dư nếu có và chốt đơn theo đúng nghiệp vụ."
      maxWidth="2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className={uiButtonSecondaryClass}
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={disableConfirm}
            className={uiButtonPrimaryClass}
          >
            <CheckCircle2 size={15} />
            {isPending ? 'Đang xử lý...' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="space-y-3.5">
          <div className="border-border bg-background-base space-y-1.5 rounded-xl border p-3.5 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted">Tổng đơn</span>
              <span className="text-foreground-base font-semibold tabular-nums">
                {formatCurrency(total)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted">Đã thu</span>
              <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatCurrency(amountPaid)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted">
                {existingOverpaidAmount > 0 ? 'Đang dư' : 'Còn cần thu'}
              </span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  existingOverpaidAmount > 0
                    ? 'text-primary-600 dark:text-primary-400'
                    : outstandingAmount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-foreground-base',
                )}
              >
                {formatCurrency(
                  existingOverpaidAmount > 0 ? existingOverpaidAmount : outstandingAmount,
                )}
              </span>
            </div>
          </div>

          {isError ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[13px] text-rose-600 dark:text-rose-400">
              {networkErrorMessage}
            </div>
          ) : null}

          {outstandingAmount > 0 ? (
            <div className="border-border bg-background-base space-y-3 rounded-xl border p-3.5">
              <div>
                <p className="text-foreground-base text-[13px] font-semibold">
                  Thu thêm trước khi hoàn tất
                </p>
                <p className="text-foreground-muted mt-0.5 text-[12px]">
                  Chọn phương thức hiển thị trong cấu hình Thanh toán.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                {paymentOptions.map((method) => {
                  const Icon = getTypeIcon(method.type);
                  const isSelected = selectedPaymentMethodId === method.id;

                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setSelectedPaymentMethodId(method.id)}
                      className={cn(
                        'rounded-xl border px-2.5 py-2.5 text-center transition-colors',
                        isSelected
                          ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300'
                          : 'border-border bg-background-secondary text-foreground-muted hover:text-foreground-base',
                      )}
                    >
                      <Icon size={16} className="mx-auto mb-1.5" />
                      <div className="truncate text-[12px] font-semibold">{method.name}</div>
                      <div className="mt-0.5 text-[10.5px] opacity-75">
                        {PAYMENT_METHOD_TYPE_LABELS[method.type]}
                      </div>
                    </button>
                  );
                })}
              </div>

              {paymentOptions.length === 0 && !isError ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[12.5px] text-amber-700 dark:text-amber-300">
                  Không có phương thức thanh toán nào đang hiện cho chi nhánh hoặc số tiền này.
                </div>
              ) : null}

              <label className="block space-y-1.5">
                <span className="text-foreground-muted text-[11.5px] font-semibold uppercase tracking-wider">
                  {selectedPaymentMethod?.type === 'CASH' ? 'Khách đưa' : 'Số tiền thu thêm'}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  readOnly={selectedPaymentMethod?.type !== 'CASH'}
                  value={
                    cashReceived
                      ? new Intl.NumberFormat('vi-VN').format(parseMoneyInput(cashReceived))
                      : ''
                  }
                  onChange={(event) => setCashReceived(event.target.value)}
                  placeholder={new Intl.NumberFormat('vi-VN').format(outstandingAmount)}
                  className={cn(uiInputClass, 'h-10 text-[15px] font-semibold tabular-nums')}
                />
              </label>

              {isUnderpaid ? (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-700 dark:text-amber-300">
                  Cần thu ít nhất {formatCurrency(outstandingAmount)} để hoàn tất đơn.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="border-border bg-background-base rounded-xl border p-3.5">
              <p className="text-foreground-base text-[13px] font-semibold">
                {existingOverpaidAmount > 0 ? 'Đơn đang dư tiền' : 'Đơn đã đủ tiền'}
              </p>
              <p className="text-foreground-muted mt-0.5 text-[12px]">
                {existingOverpaidAmount > 0
                  ? 'Chọn cách xử lý phần dư trước khi chốt đơn.'
                  : 'Có thể hoàn tất ngay nếu toàn bộ dịch vụ đã hoàn thành.'}
              </p>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-foreground-muted text-[11.5px] font-semibold uppercase tracking-wider">
              Ghi chú quyết toán
            </span>
            <textarea
              rows={3}
              value={settlementNote}
              onChange={(event) => setSettlementNote(event.target.value)}
              placeholder="Ví dụ: thu thêm lúc checkout hotel, hoàn tiền phần chênh lệch..."
              className={uiTextareaClass}
            />
          </label>
        </section>

        <section className="space-y-3.5">
          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <p className="text-foreground-base text-[13px] font-semibold">Sau khi quyết toán</p>
            <div className="mt-2.5 space-y-2 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-foreground-muted">Tổng đã thu dự kiến</span>
                <span className="text-foreground-base font-semibold tabular-nums">
                  {formatCurrency(projectedPaidAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-foreground-muted">Phần dư cần xử lý</span>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    overpaidAmount > 0
                      ? 'text-primary-600 dark:text-primary-400'
                      : 'text-foreground-base',
                  )}
                >
                  {formatCurrency(overpaidAmount)}
                </span>
              </div>
            </div>
          </div>

          {needsOverpaymentAction ? (
            <div className="border-primary-500/25 bg-primary-500/[0.05] space-y-3 rounded-xl border p-3.5">
              <div className="flex items-start gap-2.5">
                <RotateCcw
                  size={16}
                  className="text-primary-600 dark:text-primary-400 mt-0.5 shrink-0"
                />
                <div>
                  <p className="text-foreground-base text-[13px] font-semibold">Xử lý tiền dư</p>
                  <p className="text-foreground-muted mt-0.5 text-[12px]">
                    Đơn sẽ dư {formatCurrency(overpaidAmount)} sau quyết toán.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOverpaymentAction('REFUND')}
                className={cn(
                  'w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                  overpaymentAction === 'REFUND'
                    ? 'border-primary-500 bg-background-secondary text-foreground-base'
                    : 'border-border bg-background-base text-foreground-muted hover:border-primary-500/40 hover:text-foreground-base',
                )}
              >
                <p className="text-[13px] font-semibold">Hoàn tiền ngay</p>
                <p className="mt-0.5 text-[11.5px]">
                  Sinh phiếu chi và đưa lại phần chênh lệch cho khách.
                </p>
              </button>

              <button
                type="button"
                onClick={() => canKeepCredit && setOverpaymentAction('KEEP_CREDIT')}
                disabled={!canKeepCredit}
                className={cn(
                  'w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                  overpaymentAction === 'KEEP_CREDIT'
                    ? 'border-primary-500 bg-background-secondary text-foreground-base'
                    : 'border-border bg-background-base text-foreground-muted hover:border-primary-500/40 hover:text-foreground-base',
                  !canKeepCredit && 'cursor-not-allowed opacity-50',
                )}
              >
                <p className="text-[13px] font-semibold">Giữ vào công nợ âm</p>
                <p className="mt-0.5 text-[11.5px]">
                  {canKeepCredit
                    ? 'Giữ tiền dư trên hồ sơ khách để trừ cho lần sau.'
                    : 'Cần có khách hàng gắn với đơn mới dùng được lựa chọn này.'}
                </p>
              </button>

              {overpaymentAction === 'REFUND' ? (
                <div className="space-y-2">
                  <span className="text-foreground-muted text-[11.5px] font-semibold uppercase tracking-wider">
                    Phương thức hoàn tiền
                  </span>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                    {paymentOptions.map((method) => {
                      const Icon = getTypeIcon(method.type);
                      const isSelected = refundMethodId === method.id;

                      return (
                        <button
                          key={method.id}
                          type="button"
                          onClick={() => setRefundMethodId(method.id)}
                          className={cn(
                            'rounded-xl border px-2.5 py-2.5 text-center transition-colors',
                            isSelected
                              ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300'
                              : 'border-border bg-background-secondary text-foreground-muted hover:text-foreground-base',
                          )}
                        >
                          <Icon size={16} className="mx-auto mb-1.5" />
                          <div className="truncate text-[12px] font-semibold">{method.name}</div>
                          <div className="mt-0.5 text-[10.5px] opacity-75">
                            {PAYMENT_METHOD_TYPE_LABELS[method.type]}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5">
              <p className="text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">
                Không có tiền dư cần xử lý
              </p>
              <p className="mt-0.5 text-[12px] text-emerald-700/80 dark:text-emerald-300/80">
                Hệ thống sẽ hoàn tất đơn ngay sau khi thu đủ và kiểm tra điều kiện backend.
              </p>
            </div>
          )}

          <div className="border-border bg-background-base text-foreground-muted rounded-xl border p-3.5 text-[12.5px]">
            Hệ thống sẽ tự kiểm tra nếu phiên spa chưa hoàn tất, hotel chưa checkout hoặc số tiền
            thu thêm chưa đủ.
          </div>
        </section>
      </div>
    </AppDialog>
  );
}
