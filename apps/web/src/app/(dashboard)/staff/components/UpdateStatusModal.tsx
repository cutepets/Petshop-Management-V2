'use client';

import React, { useState } from 'react';
import { Check, Shield } from 'lucide-react';
import { staffApi, Staff } from '@/lib/api/staff.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

interface UpdateStatusModalProps {
  staff: Staff;
  onClose: () => void;
  onSuccess: () => void;
}

const STATUS_OPTIONS = [
  { value: 'PROBATION', label: 'Thử việc' },
  { value: 'OFFICIAL', label: 'Chính thức' },
  { value: 'LEAVE', label: 'Tạm nghỉ' },
  { value: 'LEAVING', label: 'Sắp nghỉ' },
  { value: 'RESIGNED', label: 'Đã nghỉ' },
  { value: 'QUIT', label: 'Bỏ việc' },
];

export function UpdateStatusModal({ staff, onClose, onSuccess }: UpdateStatusModalProps) {
  const [status, setStatus] = useState<string>(
    staff.status === 'WORKING' ? 'OFFICIAL' : staff.status,
  );
  const [expectedLeaveDate, setExpectedLeaveDate] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      await staffApi.update(staff.id, { status });
      toast.success('Cập nhật trạng thái thành công');
      onSuccess();
    } catch (error) {
      console.error(error);
      toast.error('Có lỗi xảy ra khi cập nhật trạng thái');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppDialog
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Cập nhật trạng thái"
      description={staff.fullName}
      icon={
        <div className="bg-amber-500/12 flex h-9 w-9 items-center justify-center rounded-xl text-amber-600 dark:text-amber-400">
          <Shield size={17} />
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className={uiButtonSecondaryClass}
          >
            Hủy
          </button>
          <button
            type="submit"
            form="update-staff-status-form"
            disabled={loading}
            className={uiButtonPrimaryClass}
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <Check size={15} />
            )}
            Lưu trạng thái
          </button>
        </>
      }
    >
      <form id="update-staff-status-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          {STATUS_OPTIONS.map((opt) => {
            const isSelected = status === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatus(opt.value)}
                className={cn(
                  'flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-[13px] transition-colors',
                  isSelected
                    ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-400 font-semibold'
                    : 'border-border bg-background-base text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base font-medium',
                )}
              >
                <span>{opt.label}</span>
                {isSelected ? <Check size={14} /> : null}
              </button>
            );
          })}
        </div>

        {['LEAVE', 'LEAVING', 'RESIGNED', 'QUIT'].includes(status) ? (
          <div className="bg-rose-500/8 rounded-xl border border-rose-500/25 p-3.5">
            <FormField label={status === 'LEAVING' ? 'Dự kiến nghỉ vào ngày' : 'Ngày nghỉ'}>
              <input
                type="date"
                className={uiInputClass}
                value={expectedLeaveDate}
                onChange={(e) => setExpectedLeaveDate(e.target.value)}
              />
            </FormField>
          </div>
        ) : null}

        <FormField label="Ghi chú (Lưu vào lịch sử)">
          <textarea
            rows={3}
            className={cn(uiTextareaClass, 'resize-none')}
            placeholder="Lý do thay đổi..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>
      </form>
    </AppDialog>
  );
}
