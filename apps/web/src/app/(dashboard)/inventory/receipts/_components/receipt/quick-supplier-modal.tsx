'use client';

import { UserPlus } from 'lucide-react';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import type { SupplierQuickForm } from './receipt.types';

interface QuickSupplierModalProps {
  isOpen: boolean;
  form: SupplierQuickForm;
  isSaving: boolean;
  onClose: () => void;
  onChange: (field: keyof SupplierQuickForm, value: string) => void;
  onSave: () => void;
}

export function QuickSupplierModal({
  isOpen,
  form,
  isSaving,
  onClose,
  onChange,
  onSave,
}: QuickSupplierModalProps) {
  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Thêm nhà cung cấp nhanh"
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-8 w-8 items-center justify-center rounded-lg">
          <UserPlus size={16} />
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            className={uiButtonPrimaryClass}
          >
            {isSaving ? 'Đang lưu...' : 'Lưu & chọn'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <FormField label="Tên nhà cung cấp" required>
          <input
            autoFocus
            type="text"
            className={uiInputClass}
            placeholder="Tên nhà cung cấp"
            value={form.name}
            onChange={(e) => onChange('name', e.target.value)}
          />
        </FormField>
        <FormField label="ID NCC">
          <input
            type="text"
            className={`${uiInputClass} uppercase`}
            placeholder="ID NCC"
            maxLength={4}
            value={form.code}
            onChange={(e) => onChange('code', e.target.value)}
          />
        </FormField>
        <FormField label="Số điện thoại">
          <input
            type="text"
            className={uiInputClass}
            placeholder="Số điện thoại"
            value={form.phone}
            onChange={(e) => onChange('phone', e.target.value)}
          />
        </FormField>
        <FormField label="Email">
          <input
            type="email"
            className={uiInputClass}
            placeholder="Email"
            value={form.email}
            onChange={(e) => onChange('email', e.target.value)}
          />
        </FormField>
        <FormField label="Địa chỉ">
          <input
            type="text"
            className={uiInputClass}
            placeholder="Địa chỉ"
            value={form.address}
            onChange={(e) => onChange('address', e.target.value)}
          />
        </FormField>
        <FormField label="Ghi chú">
          <textarea
            rows={3}
            className={`${uiTextareaClass} resize-none`}
            placeholder="Ghi chú"
            value={form.notes}
            onChange={(e) => onChange('notes', e.target.value)}
          />
        </FormField>
      </div>
    </AppDialog>
  );
}
