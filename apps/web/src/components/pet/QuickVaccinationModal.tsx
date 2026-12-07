'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Syringe } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { addYears, format } from 'date-fns';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { petApi } from '@/lib/api/pet.api';
import {
  loadVaccinesFromDB,
  VaccineOption,
} from '@/app/(dashboard)/pets/_components/pet-settings-modal';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';

type VaccinationFormValue = {
  id: string;
  vaccineName: string;
  date: string;
  nextDueDate?: string | null;
  notes?: string | null;
};

interface QuickVaccinationModalProps {
  isOpen: boolean;
  petId: string;
  onClose: () => void;
  onSaved?: () => void;
  vaccination?: VaccinationFormValue | null;
}

export function QuickVaccinationModal({
  isOpen,
  petId,
  onClose,
  onSaved,
  vaccination,
}: QuickVaccinationModalProps) {
  const queryClient = useQueryClient();
  const [isLoading, setIsLoading] = useState(false);
  const [vaccineOptions, setVaccineOptions] = useState<VaccineOption[]>([]);
  const [vaccineName, setVaccineName] = useState('');
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [nextDueDate, setNextDueDate] = useState(() =>
    format(addYears(new Date(), 1), 'yyyy-MM-dd'),
  );
  const [notes, setNotes] = useState('');

  const isEditMode = Boolean(vaccination?.id);

  useEffect(() => {
    if (!isOpen) return;
    loadVaccinesFromDB().then((opts) => setVaccineOptions(opts));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    if (vaccination) {
      setVaccineName(vaccination.vaccineName);
      setDate(
        vaccination.date
          ? format(new Date(vaccination.date), 'yyyy-MM-dd')
          : format(new Date(), 'yyyy-MM-dd'),
      );
      setNextDueDate(
        vaccination.nextDueDate ? format(new Date(vaccination.nextDueDate), 'yyyy-MM-dd') : '',
      );
      setNotes(vaccination.notes ?? '');
      return;
    }

    setDate(format(new Date(), 'yyyy-MM-dd'));
    setNextDueDate(format(addYears(new Date(), 1), 'yyyy-MM-dd'));
    setNotes('');
    setVaccineName('');
  }, [isOpen, vaccination]);

  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    if (newDate && !isEditMode) {
      setNextDueDate(format(addYears(new Date(newDate), 1), 'yyyy-MM-dd'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!vaccineName) {
      toast.error('Vui lòng chọn loại vaccine');
      return;
    }

    if (!date) {
      toast.error('Vui lòng chọn ngày tiêm');
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        vaccineName,
        date: new Date(date).toISOString(),
        ...(nextDueDate ? { nextDueDate: new Date(nextDueDate).toISOString() } : {}),
        ...(notes ? { notes } : {}),
      };

      if (vaccination?.id) {
        await petApi.updateVaccination(petId, vaccination.id, payload);
      } else {
        await petApi.addVaccination(petId, payload);
      }

      toast.success(isEditMode ? 'Cập nhật mũi tiêm thành công' : 'Thêm mũi tiêm thành công');
      queryClient.invalidateQueries({ queryKey: ['pet', petId] });
      onSaved?.();
      onClose();
    } catch (error) {
      console.error('Failed to save vaccination:', error);
      toast.error(
        isEditMode ? 'Có lỗi xảy ra khi cập nhật mũi tiêm' : 'Có lỗi xảy ra khi thêm mũi tiêm',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isEditMode ? 'Sửa mũi tiêm' : 'Thêm mũi tiêm mới'}
      description="Ghi nhận lịch sử tiêm phòng và hẹn ngày nhắc lại."
      icon={
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <Syringe size={18} />
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className={uiButtonSecondaryClass}
          >
            Hủy
          </button>
          <button
            type="submit"
            form="quick-vaccination-form"
            disabled={isLoading}
            className={uiButtonPrimaryClass}
          >
            {isLoading ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <>
                <Plus size={15} />
                {isEditMode ? 'Lưu thay đổi' : 'Lưu mũi tiêm'}
              </>
            )}
          </button>
        </>
      }
    >
      <form id="quick-vaccination-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Tên / Loại vaccine" required>
          <select
            value={vaccineName}
            onChange={(e) => setVaccineName(e.target.value)}
            className={uiSelectClass}
          >
            <option value="" disabled>
              -- Chọn loại mũi tiêm --
            </option>
            {vaccineOptions.map((opt) => (
              <option key={opt.id} value={opt.name}>
                {opt.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormGrid cols={2}>
          <FormField label="Ngày tiêm" required>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className={uiInputClass}
            />
          </FormField>

          <FormField label="Ngày hẹn nhắc lại">
            <input
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className={uiInputClass}
            />
          </FormField>
        </FormGrid>

        <FormField label="Nơi tiêm / Ghi chú" hint="Tùy chọn">
          <input
            type="text"
            placeholder="Ghi chú thêm..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={uiInputClass}
          />
        </FormField>
      </form>
    </AppDialog>
  );
}
