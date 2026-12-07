'use client';

import { NumericFormat } from 'react-number-format';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import type { ReceiptPaymentModalProps } from './receipt.types';
import { RECEIPT_PAYMENT_METHOD_OPTIONS } from './receipt.constants';
import { fmt } from './receipt.utils';

export function ReceiptPaymentModal({
  isOpen,
  form,
  debtAmount: _debtAmount,
  supplierDebtAmount,
  orderAmount,
  isPending,
  onClose,
  onChange,
  onConfirm,
}: ReceiptPaymentModalProps) {
  const suggestions = [
    { label: 'Số tiền đơn hàng', value: orderAmount },
    { label: 'Tổng nợ', value: supplierDebtAmount },
  ].filter((item) => item.value > 0);

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      eyebrow="Thanh toán phiếu nhập"
      title="Ghi nhận thanh toán cho nhà cung cấp"
      description={
        <span className="inline-flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
          <span>
            Số tiền đơn hàng: <strong className="text-foreground-base">{fmt(orderAmount)} đ</strong>
          </span>
          <span>
            Tổng nợ: <strong className="text-foreground-base">{fmt(supplierDebtAmount)} đ</strong>
          </span>
        </span>
      }
      maxWidth="xl"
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
            onClick={onConfirm}
            disabled={isPending || form.amount <= 0}
            className={uiButtonPrimaryClass}
          >
            {isPending ? 'Đang xử lý...' : 'Xác nhận thanh toán'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {suggestions.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion.label}
                type="button"
                onClick={() => onChange('amount', suggestion.value)}
                disabled={isPending}
                className="border-border bg-background-tertiary/60 hover:border-primary-500/40 hover:bg-primary-500/10 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="text-foreground-muted block text-[11px] font-semibold uppercase tracking-wider">
                  {suggestion.label}
                </span>
                <span className="text-foreground-base mt-1 block text-base font-bold tabular-nums">
                  {fmt(suggestion.value)} đ
                </span>
              </button>
            ))}
          </div>
        ) : null}

        <FormGrid cols={2}>
          <FormField label="Số tiền thanh toán">
            <NumericFormat
              thousandSeparator="."
              decimalSeparator=","
              allowNegative={false}
              value={form.amount || ''}
              placeholder="0"
              className={`${uiInputClass} font-semibold tabular-nums`}
              onValueChange={(values) => onChange('amount', Math.max(0, values.floatValue || 0))}
            />
          </FormField>

          <FormField label="Hình thức thanh toán">
            <select
              value={form.paymentMethod}
              onChange={(event) => onChange('paymentMethod', event.target.value)}
              className={uiSelectClass}
            >
              {RECEIPT_PAYMENT_METHOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </FormField>
        </FormGrid>

        <FormField label="Ghi chú thanh toán">
          <textarea
            rows={3}
            value={form.notes}
            onChange={(event) => onChange('notes', event.target.value)}
            placeholder="Nhập ghi chú cho lần thanh toán này"
            className={`${uiTextareaClass} resize-none`}
          />
        </FormField>
      </div>
    </AppDialog>
  );
}
