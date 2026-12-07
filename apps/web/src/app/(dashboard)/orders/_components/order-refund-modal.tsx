'use client';

import { useState, useEffect } from 'react';
import { Loader2, TriangleAlert, RefreshCw, XCircle } from 'lucide-react';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass, uiTextareaClass } from '@/components/ui/form-layout';

interface OrderRefundModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    status: 'PARTIALLY_REFUNDED' | 'FULLY_REFUNDED';
    reason?: string;
  }) => void;
  orderNumber: string;
  isPending?: boolean;
}

export function OrderRefundModal({
  isOpen,
  onClose,
  onConfirm,
  orderNumber,
  isPending,
}: OrderRefundModalProps) {
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'PARTIALLY_REFUNDED' | 'FULLY_REFUNDED'>('FULLY_REFUNDED');

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setStatus('FULLY_REFUNDED');
    }
  }, [isOpen]);

  const handleConfirm = () => {
    onConfirm({ status, reason: reason.trim() || undefined });
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      title="Xác nhận hoàn tiền"
      icon={
        <div className="bg-purple-500/12 flex h-9 w-9 items-center justify-center rounded-xl text-purple-600 dark:text-purple-400">
          <TriangleAlert size={18} />
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className={uiButtonSecondaryClass}
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isPending}
            className="shadow-xs inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-purple-600 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isPending ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <TriangleAlert size={15} />
            )}
            Xác nhận
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-foreground-muted text-[13px] leading-relaxed">
          Cập nhật trạng thái hoàn tiền cho đơn hàng{' '}
          <strong className="text-foreground-base font-mono">{orderNumber}</strong>. Mọi thay đổi sẽ
          được lưu vào lịch sử đơn hàng.
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setStatus('PARTIALLY_REFUNDED')}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 transition-colors ${
              status === 'PARTIALLY_REFUNDED'
                ? 'border-purple-500 bg-purple-500/10 text-purple-700 dark:text-purple-300'
                : 'border-border bg-background-base text-foreground-muted hover:bg-background-tertiary'
            }`}
          >
            <RefreshCw size={18} strokeWidth={status === 'PARTIALLY_REFUNDED' ? 2.5 : 2} />
            <span className="text-[13px] font-semibold">Hoàn một phần</span>
          </button>
          <button
            type="button"
            onClick={() => setStatus('FULLY_REFUNDED')}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 transition-colors ${
              status === 'FULLY_REFUNDED'
                ? 'border-purple-500 bg-purple-500/10 text-purple-700 dark:text-purple-300'
                : 'border-border bg-background-base text-foreground-muted hover:bg-background-tertiary'
            }`}
          >
            <XCircle size={18} strokeWidth={status === 'FULLY_REFUNDED' ? 2.5 : 2} />
            <span className="text-[13px] font-semibold">Đã hoàn đủ</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-foreground-secondary block text-[12.5px] font-semibold">
            Lý do hoàn tiền (không bắt buộc)
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ví dụ: Khách trả lại một phần dịch vụ do đổi ý..."
            rows={3}
            className={`${uiTextareaClass} resize-none`}
          />
        </div>
      </div>
    </AppDialog>
  );
}
