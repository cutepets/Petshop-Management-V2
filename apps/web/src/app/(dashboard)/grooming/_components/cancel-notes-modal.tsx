'use client';

import { useState, useEffect } from 'react';
import { AlertTriangle, XCircle } from 'lucide-react';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  uiButtonDangerClass,
  uiButtonSecondaryClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

interface CancelNotesModalProps {
  // Legacy props (used by grooming-board.tsx kanban drag-drop cancel)
  session?: any;
  onCancel?: () => void;
  // New unified props (used by grooming-session-dialog.tsx)
  isOpen?: boolean;
  title?: string;
  placeholder?: string;
  onClose?: () => void;
  // Shared
  onConfirm: (notes: string) => void;
}

export function CancelNotesModal({
  session,
  onCancel,
  isOpen,
  title,
  placeholder,
  onClose,
  onConfirm,
}: CancelNotesModalProps) {
  const [note, setNote] = useState('');
  const open = isOpen ?? true;

  // Reset note khi modal mở lại
  useEffect(() => {
    if (open) setNote('');
  }, [open]);

  const handleClose = () => {
    setNote('');
    onClose?.();
    onCancel?.();
  };

  return (
    <AppDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
      title={title || 'Hủy phiên SPA'}
      description={
        session?.petName ? (
          <>
            Thú cưng: <span className="text-foreground-base font-semibold">{session.petName}</span>
          </>
        ) : undefined
      }
      icon={
        <div className="border-error/20 bg-error/10 text-error flex h-10 w-10 items-center justify-center rounded-xl border">
          <AlertTriangle size={18} />
        </div>
      }
      maxWidth="sm"
      footer={
        <>
          <button type="button" onClick={handleClose} className={uiButtonSecondaryClass}>
            Quay lại
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(note);
              setNote('');
            }}
            className={uiButtonDangerClass}
          >
            <XCircle size={14} />
            Xác nhận hủy
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <FormField label="Lý do hủy (tùy chọn)" htmlFor="grooming-cancel-reason">
          <textarea
            id="grooming-cancel-reason"
            autoFocus
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={placeholder || 'VD: Khách báo hủy, thú cưng bị bệnh...'}
            className={`${uiTextareaClass} resize-none`}
          />
        </FormField>
        <p className="text-foreground-muted text-[11.5px] leading-snug">
          Phiên sẽ chuyển sang trạng thái <span className="text-error font-semibold">Đã hủy</span>.
          Lý do sẽ được lưu vào ghi chú (nếu có).
        </p>
      </div>
    </AppDialog>
  );
}
