'use client';

import { useState } from 'react';
import { CheckSquare, Loader2 } from 'lucide-react';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass, uiTextareaClass } from '@/components/ui/form-layout';

interface ApproveOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: { note?: string }) => void;
  orderNumber: string;
  isPending: boolean;
}

export function ApproveOrderModal({
  isOpen,
  onClose,
  onConfirm,
  orderNumber,
  isPending,
}: ApproveOrderModalProps) {
  const [note, setNote] = useState('');

  const handleSubmit = () => {
    onConfirm({ note: note.trim() || undefined });
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      title="Duyệt đơn hàng"
      icon={
        <div className="bg-info/15 text-info flex h-9 w-9 items-center justify-center rounded-xl">
          <CheckSquare size={18} />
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
            onClick={handleSubmit}
            disabled={isPending}
            className="bg-info shadow-xs hover:bg-info/90 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isPending ? <Loader2 size={15} className="animate-spin" /> : <CheckSquare size={15} />}
            Duyệt đơn
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="border-border bg-background-base rounded-xl border px-3.5 py-2.5">
          <p className="text-foreground-muted text-[11.5px] font-medium">Đơn hàng</p>
          <p className="text-primary-600 dark:text-primary-400 mt-0.5 font-mono text-[14px] font-bold">
            {orderNumber}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-foreground-secondary block text-[12.5px] font-semibold">
            Ghi chú (tùy chọn)
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nhập ghi chú khi duyệt..."
            rows={3}
            className={`${uiTextareaClass} resize-none`}
          />
        </div>
      </div>
    </AppDialog>
  );
}
