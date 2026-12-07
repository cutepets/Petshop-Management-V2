'use client';

import { useEffect, useMemo, useState } from 'react';
import { CreditCard, Plus, Trash2 } from 'lucide-react';
import { POINTS_REDEMPTION_RATE } from '@petshop/shared';
import type { PaymentMethod } from '@/lib/api/settings.api';
import { moneyAmountToInputString, normalizeMoneyAmount } from './payment-modal.utils';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';

type MultiPaymentDraft = {
  method: string;
  amount: number;
  paymentAccountId?: string;
  paymentAccountLabel?: string;
};

interface MultiPaymentRowState {
  key: string;
  paymentMethodId: string;
  amount: string;
}

export interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartTotal: number;
  customerPoints?: number;
  paymentMethods: PaymentMethod[];
  initialPayments: MultiPaymentDraft[];
  minimumMethods?: number;
  title?: string;
  description?: string;
  onConfirm: (payload: { payments: MultiPaymentDraft[] }) => void;
  /** Gọi khi hình thức đầu tiên là BANK/EWALLET — để trigger QR modal */
  onRequestQr?: (paymentAccountId: string, amount: number) => void;
  /** Tỷ lệ quy đổi: 1 điểm = N VND */
  loyaltyPointValue?: number;
}

const ROW_LIMIT = 3;

function formatMoney(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(value)}đ`;
}

function parseMoney(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function formatMoneyInput(value: string) {
  const parsed = parseMoney(value);
  return parsed > 0 ? new Intl.NumberFormat('vi-VN').format(parsed) : '';
}

function createRow(methodId = '', amount = ''): MultiPaymentRowState {
  return {
    key: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    paymentMethodId: methodId,
    amount,
  };
}

export function PaymentModal({
  isOpen,
  onClose,
  cartTotal,
  customerPoints = 0,
  paymentMethods,
  initialPayments,
  minimumMethods = 1,
  title = 'Thanh toán nhiều hình thức',
  description,
  onConfirm,
  onRequestQr,
  loyaltyPointValue = POINTS_REDEMPTION_RATE,
}: PaymentModalProps) {
  const [rows, setRows] = useState<MultiPaymentRowState[]>([]);
  const [isPrimaryManual, setIsPrimaryManual] = useState(false);
  const normalizedCartTotal = normalizeMoneyAmount(cartTotal);

  const paymentMethodMap = useMemo(
    () => new Map(paymentMethods.map((method) => [method.id, method])),
    [paymentMethods],
  );

  useEffect(() => {
    if (!isOpen) return;

    if (initialPayments.length > 1) {
      setRows(
        initialPayments.map((payment) =>
          createRow(payment.paymentAccountId ?? '', moneyAmountToInputString(payment.amount)),
        ),
      );
      setIsPrimaryManual(true);
      return;
    }

    const initialMethodId = initialPayments[0]?.paymentAccountId ?? paymentMethods[0]?.id ?? '';
    setRows(
      minimumMethods > 1
        ? [
            createRow(initialMethodId, moneyAmountToInputString(normalizedCartTotal)),
            createRow('', ''),
          ]
        : [createRow(initialMethodId, moneyAmountToInputString(normalizedCartTotal))],
    );
    setIsPrimaryManual(false);
  }, [initialPayments, isOpen, minimumMethods, normalizedCartTotal, paymentMethods]);

  const rowsWithMethods = useMemo(
    () =>
      rows.map((row) => ({
        ...row,
        method: paymentMethodMap.get(row.paymentMethodId) ?? null,
        parsedAmount: parseMoney(row.amount),
      })),
    [paymentMethodMap, rows],
  );

  const allocatedAmount = rowsWithMethods.reduce((sum, row) => sum + row.parsedAmount, 0);
  const remainingAmount = Math.max(0, normalizedCartTotal - allocatedAmount);
  const isOverAllocated = allocatedAmount > normalizedCartTotal;
  const usableRows = rowsWithMethods.filter((row) => row.method && row.parsedAmount > 0);
  const hasDuplicateMethods =
    new Set(usableRows.map((row) => row.paymentMethodId)).size !== usableRows.length;

  const syncPrimaryAmount = (draftRows: MultiPaymentRowState[]) => {
    if (isPrimaryManual || draftRows.length === 0) return draftRows;

    const restAmount = draftRows.slice(1).reduce((sum, row) => sum + parseMoney(row.amount), 0);
    const nextPrimaryAmount = Math.max(0, normalizedCartTotal - restAmount);
    return draftRows.map((row, index) =>
      index === 0 ? { ...row, amount: moneyAmountToInputString(nextPrimaryAmount) } : row,
    );
  };

  const updateRow = (
    targetKey: string,
    patch: Partial<MultiPaymentRowState>,
    manualPrimary = false,
  ) => {
    setRows((current) => {
      const nextRows = current.map((row) => (row.key === targetKey ? { ...row, ...patch } : row));
      return syncPrimaryAmount(nextRows);
    });

    if (manualPrimary) {
      setIsPrimaryManual(true);
    }
  };

  const removeRow = (targetKey: string) => {
    setRows((current) => {
      const nextRows = current.filter((row) => row.key !== targetKey);
      return syncPrimaryAmount(nextRows);
    });
  };

  const addRow = () => {
    if (rows.length >= ROW_LIMIT) return;

    const usedIds = new Set(rows.map((row) => row.paymentMethodId).filter(Boolean));
    const nextMethod = paymentMethods.find((method) => !usedIds.has(method.id));
    setRows((current) => [...syncPrimaryAmount(current), createRow(nextMethod?.id ?? '', '')]);
  };

  const canConfirm =
    usableRows.length >= minimumMethods && !isOverAllocated && !hasDuplicateMethods;

  const handleConfirm = () => {
    if (!canConfirm) return;
    const payments = usableRows.map((row) => ({
      method: row.method!.type,
      amount: row.parsedAmount,
      paymentAccountId: row.method!.id,
      paymentAccountLabel: row.method!.name,
    }));

    const primaryMethod = usableRows[0]?.method;
    if (
      onRequestQr &&
      primaryMethod &&
      (primaryMethod.type === 'BANK' || primaryMethod.type === 'EWALLET') &&
      usableRows.length === 1
    ) {
      onRequestQr(primaryMethod.id, usableRows[0].parsedAmount);
      return;
    }

    onConfirm({ payments });
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <CreditCard size={17} />
        </div>
      }
      maxWidth="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canConfirm}
            className={uiButtonPrimaryClass}
          >
            Lưu thanh toán
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="divide-border border-border bg-background-base grid grid-cols-3 divide-x rounded-xl border p-3 text-center">
          <div className="px-1">
            <div className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
              Cần thanh toán
            </div>
            <div className="text-foreground-base mt-1 text-[16px] font-bold tabular-nums sm:text-[18px]">
              {formatMoney(normalizedCartTotal)}
            </div>
          </div>
          <div className="px-1">
            <div className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
              Tổng đã chia
            </div>
            <div
              className={`mt-1 text-[16px] font-bold tabular-nums sm:text-[18px] ${
                allocatedAmount >= normalizedCartTotal ? 'text-success' : 'text-sky-500'
              }`}
            >
              {formatMoney(allocatedAmount)}
            </div>
          </div>
          <div className="px-1">
            <div className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
              {isOverAllocated ? 'Vượt mức' : remainingAmount > 0 ? 'Còn thiếu' : 'Đã đủ'}
            </div>
            <div
              className={`mt-1 text-[16px] font-bold tabular-nums sm:text-[18px] ${
                isOverAllocated
                  ? 'text-error'
                  : remainingAmount > 0
                    ? 'text-warning'
                    : 'text-success'
              }`}
            >
              {formatMoney(
                isOverAllocated ? allocatedAmount - normalizedCartTotal : remainingAmount,
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {rowsWithMethods.map((row, index) => {
            const availableMethods = paymentMethods.filter(
              (pm) =>
                pm.id === row.paymentMethodId || !rows.some((r) => r.paymentMethodId === pm.id),
            );

            return (
              <div
                key={row.key}
                className="grid items-start gap-2.5 sm:grid-cols-[minmax(0,1.25fr)_minmax(160px,0.75fr)_auto]"
              >
                <div>
                  <select
                    value={row.paymentMethodId}
                    onChange={(event) =>
                      updateRow(row.key, { paymentMethodId: event.target.value })
                    }
                    className={`${uiSelectClass} h-10`}
                  >
                    <option value="">Chọn phương thức</option>
                    {availableMethods.map((paymentMethod) => (
                      <option key={paymentMethod.id} value={paymentMethod.id}>
                        {paymentMethod.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatMoneyInput(row.amount)}
                    onChange={(event) => {
                      let valStr = event.target.value.replace(/\D/g, '');
                      if (row.method?.type === 'POINTS') {
                        const maxPointsAmount = customerPoints * loyaltyPointValue;
                        const val = Math.min(Number(valStr), maxPointsAmount);
                        valStr = val > 0 ? val.toString() : '';
                      }
                      updateRow(row.key, { amount: valStr }, index === 0);
                    }}
                    placeholder={
                      index === 0
                        ? new Intl.NumberFormat('vi-VN').format(normalizedCartTotal)
                        : 'Nhập số tiền'
                    }
                    className={`${uiInputClass} h-10 text-right font-semibold tabular-nums`}
                  />
                  {row.method?.type === 'POINTS' && customerPoints > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        const maxAmount = customerPoints * loyaltyPointValue;
                        updateRow(row.key, { amount: maxAmount.toString() }, index === 0);
                      }}
                      className="text-primary-600 dark:text-primary-400 mt-1 w-full text-right text-[11.5px] hover:underline"
                    >
                      Tối đa:{' '}
                      {new Intl.NumberFormat('vi-VN').format(customerPoints * loyaltyPointValue)}đ (
                      {customerPoints} điểm)
                    </button>
                  ) : null}
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    disabled={rows.length <= minimumMethods}
                    className="border-border bg-background-base text-foreground-muted hover:border-error/30 hover:bg-error/10 hover:text-error inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col items-start gap-2.5 pt-1">
          <button
            type="button"
            onClick={addRow}
            disabled={rows.length >= ROW_LIMIT || rows.length >= paymentMethods.length}
            className="border-border text-foreground-muted hover:border-primary-500/50 hover:bg-primary-500/5 hover:text-primary-600 inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed px-3 text-[12.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={14} />
            Thêm hình thức
          </button>
          <div className="space-y-1 text-[12.5px]">
            {hasDuplicateMethods ? (
              <div className="text-error font-medium">Đã có phương thức trùng lặp.</div>
            ) : null}
            {isOverAllocated ? (
              <div className="text-error font-medium">
                Tổng số tiền đang vượt quá số cần thanh toán.
              </div>
            ) : null}
            {!hasDuplicateMethods && !isOverAllocated && remainingAmount > 0 ? (
              <div className="text-warning font-medium">
                Bạn có thể lưu thanh toán chưa đủ nếu khách gửi trước một phần.
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
