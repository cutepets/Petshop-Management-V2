'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { useAuthorization } from '@/hooks/useAuthorization';
import { hotelApi, Cage } from '@/lib/api/hotel.api';

interface ManageCagesDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ManageCagesDialog({ isOpen, onClose }: ManageCagesDialogProps) {
  const queryClient = useQueryClient();
  const { hasAnyPermission } = useAuthorization();

  const [name, setName] = useState('');
  const [lineType, setLineType] = useState<Cage['type']>('REGULAR');
  const [description, setDescription] = useState('');
  const canManageCages = hasAnyPermission(['hotel.create', 'hotel.update', 'hotel.cancel']);

  const createCageMutation = useMutation({
    mutationFn: hotelApi.createCage,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cages'] });
      setName('');
      setDescription('');
      setLineType('REGULAR');
      onClose();
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCages) return;
    createCageMutation.mutate({
      name,
      type: lineType,
      description,
    });
  };

  if (!isOpen || !canManageCages) return null;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Thêm chuồng mới"
      description="Khởi tạo một chuồng (lồng/phòng) mới để nuôi gửi thú cưng."
      maxWidth="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="submit"
            form="manage-cages-form"
            disabled={!canManageCages || createCageMutation.isPending}
            className={uiButtonPrimaryClass}
          >
            {createCageMutation.isPending ? 'Đang tạo...' : 'Lưu thông tin'}
          </button>
        </>
      }
    >
      <form id="manage-cages-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Tên chuồng (Số phòng)" htmlFor="manage-cage-name" required>
          <input
            id="manage-cage-name"
            required
            value={name}
            disabled={!canManageCages}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: P-01, V-02..."
            className={uiInputClass}
          />
        </FormField>

        <FormField label="Phân loại" htmlFor="manage-cage-type">
          <select
            id="manage-cage-type"
            value={lineType}
            disabled={!canManageCages}
            onChange={(e) => setLineType(e.target.value as Cage['type'])}
            className={uiSelectClass}
          >
            <option value="REGULAR">Chuồng Thường</option>
            <option value="HOLIDAY">Chuồng VIP – Lễ/Tết</option>
          </select>
        </FormField>

        <FormField label="Mô tả (Tùy chọn)" htmlFor="manage-cage-desc">
          <textarea
            id="manage-cage-desc"
            value={description}
            disabled={!canManageCages}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Kích thước, vị trí..."
            rows={3}
            className={uiTextareaClass}
          />
        </FormField>
      </form>
    </AppDialog>
  );
}
