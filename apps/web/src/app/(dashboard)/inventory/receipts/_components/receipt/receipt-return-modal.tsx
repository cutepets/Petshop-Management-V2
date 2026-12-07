'use client';

import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import type { ReceiptReturnModalProps } from './receipt.types';
import { RECEIPT_PAYMENT_METHOD_OPTIONS } from './receipt.constants';
import { fmt } from './receipt.utils';

export function ReceiptReturnModal({
  isOpen,
  form,
  estimatedRefundAmount,
  isPending,
  onClose,
  onChangeNotes,
  onChangeQuantity,
  onChangeSettlementMode,
  onChangeRefundPaymentMethod,
  onConfirm,
}: ReceiptReturnModalProps) {
  const shouldShowSettlementOptions = estimatedRefundAmount > 0;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      eyebrow="Hoàn trả phiếu nhập"
      title="Chọn hàng cần hoàn trả cho nhà cung cấp"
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
            onClick={onConfirm}
            disabled={isPending}
            className={uiButtonPrimaryClass}
          >
            {isPending ? 'Đang xử lý...' : 'Xác nhận hoàn trả'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="custom-scrollbar max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
          {form.items.map((item) => (
            <div
              key={item.receiptItemId}
              className="border-border bg-background-tertiary/50 grid gap-3 rounded-xl border px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_132px] sm:items-center"
            >
              <div className="min-w-0">
                <div className="text-foreground-base truncate text-[13.5px] font-semibold">
                  {item.name}
                </div>
                <div className="text-foreground-muted mt-0.5 text-xs tabular-nums">
                  {item.sku || 'Không có mã'} • Có thể hoàn {item.availableQty}
                </div>
              </div>
              <FormField label="Số lượng hoàn">
                <input
                  type="number"
                  min={0}
                  max={item.availableQty}
                  value={item.quantity}
                  onChange={(event) =>
                    onChangeQuantity(item.receiptItemId, Number(event.target.value))
                  }
                  className={`${uiInputClass} text-right font-semibold tabular-nums`}
                />
              </FormField>
            </div>
          ))}
        </div>

        {shouldShowSettlementOptions ? (
          <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3.5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Tiền NCC hoàn lại
              </div>
              <div className="text-foreground-secondary mt-1 text-[13px]">
                Đợt hoàn này dự kiến tạo ra khoản hoàn lại{' '}
                <span className="text-foreground-base font-semibold tabular-nums">
                  {fmt(estimatedRefundAmount)} đ
                </span>
                .
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onChangeSettlementMode('CREATE_REFUND')}
                disabled={isPending}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  form.settlementMode === 'CREATE_REFUND'
                    ? 'border-primary-500 bg-primary-500/10'
                    : 'border-border bg-background-secondary hover:border-primary-500/40'
                }`}
              >
                <span className="text-foreground-muted block text-[11px] font-semibold uppercase tracking-wider">
                  Tạo phiếu thu
                </span>
                <span className="text-foreground-base mt-0.5 block text-[13px] font-semibold">
                  Ghi nhận NCC hoàn tiền ngay
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeSettlementMode('OFFSET_DEBT')}
                disabled={isPending}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  form.settlementMode === 'OFFSET_DEBT'
                    ? 'border-primary-500 bg-primary-500/10'
                    : 'border-border bg-background-secondary hover:border-primary-500/40'
                }`}
              >
                <span className="text-foreground-muted block text-[11px] font-semibold uppercase tracking-wider">
                  Trừ nợ
                </span>
                <span className="text-foreground-base mt-0.5 block text-[13px] font-semibold">
                  Giữ lại để bù công nợ NCC
                </span>
              </button>
            </div>

            {form.settlementMode === 'CREATE_REFUND' ? (
              <FormField label="Hình thức thanh toán">
                <select
                  value={form.refundPaymentMethod}
                  onChange={(event) => onChangeRefundPaymentMethod(event.target.value)}
                  disabled={isPending}
                  className={uiSelectClass}
                >
                  {RECEIPT_PAYMENT_METHOD_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : null}
          </div>
        ) : null}

        <FormField label="Ghi chú hoàn trả">
          <textarea
            rows={3}
            value={form.notes}
            onChange={(event) => onChangeNotes(event.target.value)}
            placeholder="Nhập lý do hoặc ghi chú cho đợt hoàn trả"
            className={`${uiTextareaClass} resize-none`}
          />
        </FormField>
      </div>
    </AppDialog>
  );
}
