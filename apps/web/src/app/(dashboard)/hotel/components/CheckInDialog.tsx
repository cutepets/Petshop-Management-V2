'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { useAuthorization } from '@/hooks/useAuthorization';
import { hotelApi, Cage, HotelStay } from '@/lib/api/hotel.api';
import {
  buildBookedStayCheckInPayload,
  buildNewStayCheckInPayload,
  deriveCheckInDialogDefaults,
} from './check-in-dialog.utils';

interface CheckInDialogProps {
  slotIndex?: number | null;
  bookedStay?: HotelStay | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function CheckInDialog({
  slotIndex,
  bookedStay,
  isOpen,
  onClose,
}: CheckInDialogProps) {
  const queryClient = useQueryClient();
  const { hasAnyPermission } = useAuthorization();

  const [petName, setPetName] = useState('');
  const petId = bookedStay?.petId || 'TEMP_ID';
  const [lineType, setLineType] = useState<Cage['type']>('REGULAR');
  const [notes, setNotes] = useState('');
  const [accessories, setAccessories] = useState('');
  const [estCheckOut, setEstCheckOut] = useState('');
  const canCheckIn = hasAnyPermission(['hotel.create', 'hotel.checkin']);

  // Pre-fill from booked stay
  useEffect(() => {
    const defaults = deriveCheckInDialogDefaults(bookedStay);
    setPetName(defaults.petName);
    setLineType(defaults.lineType);
    setNotes(defaults.notes);
    setAccessories(defaults.accessories);
    setEstCheckOut(defaults.estimatedCheckOut);
  }, [bookedStay, isOpen]);

  const checkInMutation = useMutation({
    mutationFn: (data: {
      slotIndex?: number | null;
      petId: string;
      petName: string;
      notes: string;
      accessories: string;
      estimatedCheckOut: string;
    }) =>
      bookedStay
        ? hotelApi.updateStay(bookedStay.id, buildBookedStayCheckInPayload(data))
        : hotelApi.createStay(buildNewStayCheckInPayload(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cages'] });
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      // Reset form state
      setNotes('');
      setAccessories('');
      setEstCheckOut('');
      onClose();
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCheckIn) return;

    checkInMutation.mutate({
      slotIndex: slotIndex ?? null,
      petId,
      petName: bookedStay?.petName || '',
      estimatedCheckOut: estCheckOut,
      notes,
      accessories,
    });
  };

  if (!isOpen || !canCheckIn) return null;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Xác nhận Check-in"
      description="Điền thông tin thú cưng để bắt đầu gửi tại khách sạn."
      maxWidth="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="submit"
            form="hotel-checkin-form"
            disabled={!canCheckIn || checkInMutation.isPending}
            className={uiButtonPrimaryClass}
          >
            {checkInMutation.isPending ? 'Đang xử lý...' : 'Xác nhận Check-in'}
          </button>
        </>
      }
    >
      <form id="hotel-checkin-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Tên thú cưng">
          <div className="border-input-border bg-input-disabled text-foreground-secondary flex h-9 w-full items-center rounded-lg border px-3 text-[13.5px] font-medium">
            {bookedStay?.petName || 'Chưa chọn'}
          </div>
        </FormField>

        <FormField label="Ngày dự kiến trả (Tùy chọn)" htmlFor="hotel-checkin-est-out">
          <input
            id="hotel-checkin-est-out"
            type="date"
            value={estCheckOut}
            disabled={!canCheckIn}
            onChange={(e) => setEstCheckOut(e.target.value)}
            min={format(new Date(), 'yyyy-MM-dd')}
            className={uiInputClass}
          />
        </FormField>

        <FormField label="Đồ đi kèm" htmlFor="hotel-checkin-accessories">
          <textarea
            id="hotel-checkin-accessories"
            value={accessories}
            disabled={!canCheckIn}
            onChange={(e) => setAccessories(e.target.value)}
            placeholder="Ví dụ: Lồng vận chuyển, dây dắt, áo..."
            rows={2}
            className={uiTextareaClass}
          />
        </FormField>

        <FormField label="Ghi chú thêm" htmlFor="hotel-checkin-notes">
          <textarea
            id="hotel-checkin-notes"
            value={notes}
            disabled={!canCheckIn}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ví dụ: Ăn hạt nhỏ, sợ tiếng ồn..."
            rows={3}
            className={uiTextareaClass}
          />
        </FormField>
      </form>
    </AppDialog>
  );
}
