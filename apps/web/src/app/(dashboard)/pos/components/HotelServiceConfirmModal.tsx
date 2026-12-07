'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CartItem } from '@petshop/shared';
import type { PaymentMethod } from '@/lib/api/settings.api';
import {
  buildSuggestedHotelSlotAssignments,
  getSuggestedHotelPrepaymentAmount,
} from './pos-hotel-prepayment.utils';
import {
  formatHotelDepositMoneyInput,
  getHotelDepositValidationError,
  parseHotelDepositMoneyInput,
} from './hotel-service-confirm.utils';

export type HotelServiceConfirmPayload = {
  checkedInAt: string;
  depositAmount: number;
  paymentMethod?: string;
  paymentAccountId?: string;
  paymentAccountLabel?: string;
  petAssignments: Array<{
    petId: string;
    slotIndex: number;
    estimatedCheckOut?: string;
    accessories?: string;
    notes?: string;
  }>;
};

type PetProfile = {
  id: string;
  petCode?: string | null;
  name?: string | null;
};

type HotelServiceConfirmModalProps = {
  isOpen: boolean;
  hotelItems: CartItem[];
  stays: Array<{ slotIndex?: number | null }>;
  petProfiles?: PetProfile[];
  paymentMethods: PaymentMethod[];
  cartTotalHotelLike: number;
  onClose: () => void;
  onConfirm: (payload: HotelServiceConfirmPayload) => void;
};

type AssignmentDraft = {
  petId: string;
  petCode: string;
  petName?: string;
  serviceNames: string[];
  slotIndex: string;
  estimatedCheckOut: string;
  accessories: string;
  notes: string;
};

function toDateTimeLocalValue(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const offset = date.getTimezoneOffset();
  const localDate = new Date(date.getTime() - offset * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function fromDateTimeLocalValue(value: string) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function buildAssignmentDrafts(
  hotelItems: CartItem[],
  stays: Array<{ slotIndex?: number | null }>,
  petProfiles: PetProfile[],
) {
  const petProfileMap = new Map(
    petProfiles.map(
      (pet) =>
        [pet.id, { petCode: pet.petCode ?? undefined, petName: pet.name ?? undefined }] as const,
    ),
  );
  const groupedPets = new Map<
    string,
    {
      petId: string;
      petCode?: string;
      petName?: string;
      serviceNames: string[];
      estimatedCheckOut?: string;
      accessories?: string;
      notes?: string;
      slotIndex?: number | null;
    }
  >();

  for (const item of hotelItems) {
    const petId = item.hotelDetails?.petId ?? item.petId;
    if (!petId) continue;
    const petProfile = petProfileMap.get(petId);

    const current = groupedPets.get(petId) ?? {
      petId,
      petCode: petProfile?.petCode,
      petName: item.petName ?? petProfile?.petName,
      serviceNames: [],
      estimatedCheckOut: item.hotelDetails?.estimatedCheckOut ?? item.hotelDetails?.checkOut,
      accessories: item.hotelDetails?.accessories,
      notes: item.hotelDetails?.notes,
      slotIndex: item.hotelDetails?.slotIndex,
    };

    current.petCode = current.petCode ?? petProfile?.petCode;
    current.petName = current.petName ?? item.petName ?? petProfile?.petName;
    current.serviceNames.push(item.description);
    current.estimatedCheckOut =
      current.estimatedCheckOut ??
      item.hotelDetails?.estimatedCheckOut ??
      item.hotelDetails?.checkOut;
    current.accessories = current.accessories ?? item.hotelDetails?.accessories;
    current.notes = current.notes ?? item.hotelDetails?.notes;
    current.slotIndex = current.slotIndex ?? item.hotelDetails?.slotIndex;
    groupedPets.set(petId, current);
  }

  const groupedValues = Array.from(groupedPets.values());
  const suggestedSlots = buildSuggestedHotelSlotAssignments(
    groupedValues.map((pet) => ({ petId: pet.petId })),
    stays,
  );
  const suggestedSlotMap = new Map(
    suggestedSlots.map((entry) => [entry.petId, entry.slotIndex] as const),
  );

  return groupedValues.map<AssignmentDraft>((pet) => ({
    petId: pet.petId,
    petCode: pet.petCode ?? pet.petId,
    petName: pet.petName,
    serviceNames: pet.serviceNames,
    slotIndex:
      pet.slotIndex != null
        ? String(pet.slotIndex)
        : suggestedSlotMap.get(pet.petId) != null
          ? String(suggestedSlotMap.get(pet.petId))
          : '',
    estimatedCheckOut: toDateTimeLocalValue(pet.estimatedCheckOut),
    accessories: pet.accessories ?? '',
    notes: pet.notes ?? '',
  }));
}

export function HotelServiceConfirmModal({
  isOpen,
  hotelItems,
  stays,
  petProfiles = [],
  paymentMethods,
  cartTotalHotelLike,
  onClose,
  onConfirm,
}: HotelServiceConfirmModalProps) {
  const [checkedInAt, setCheckedInAt] = useState('');
  const [estimatedCheckOut, setEstimatedCheckOut] = useState('');
  const [depositAmountInput, setDepositAmountInput] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [assignments, setAssignments] = useState<AssignmentDraft[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const didInitializeOpenSessionRef = useRef(false);

  const suggestedDepositAmount = useMemo(
    () =>
      getSuggestedHotelPrepaymentAmount({
        cartTotalHotelLike,
        hotelPetCount: assignments.length,
      }),
    [assignments.length, cartTotalHotelLike],
  );

  useEffect(() => {
    if (!isOpen) {
      didInitializeOpenSessionRef.current = false;
      return;
    }
    if (didInitializeOpenSessionRef.current) return;

    const now = new Date();
    const nextAssignments = buildAssignmentDrafts(hotelItems, stays, petProfiles);
    const nextSuggestedDepositAmount = getSuggestedHotelPrepaymentAmount({
      cartTotalHotelLike,
      hotelPetCount: nextAssignments.length,
    });

    setCheckedInAt(toDateTimeLocalValue(now.toISOString()));
    setEstimatedCheckOut(
      nextAssignments.find((assignment) => assignment.estimatedCheckOut)?.estimatedCheckOut ?? '',
    );
    setDepositAmountInput(String(nextSuggestedDepositAmount));
    setPaymentMethodId(paymentMethods[0]?.id ?? '');
    setAssignments(nextAssignments);
    setErrorMessage(null);
    didInitializeOpenSessionRef.current = true;
  }, [cartTotalHotelLike, hotelItems, isOpen, paymentMethods, petProfiles, stays]);

  const handleAssignmentChange = (petId: string, field: keyof AssignmentDraft, value: string) => {
    setAssignments((current) =>
      current.map((assignment) =>
        assignment.petId === petId
          ? {
              ...assignment,
              [field]: value,
            }
          : assignment,
      ),
    );
    setErrorMessage(null);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-90 flex items-center justify-center app-modal-overlay p-4">
      <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        <div className="border-b border-border px-6 py-5">
          <h2 className="text-xl font-bold text-foreground">Xác nhận check-in và cọc Hotel</h2>
        </div>

        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4 overflow-y-auto px-6 py-5 lg:max-h-[70vh] lg:border-r lg:border-border">
            {assignments.map((assignment, index) => (
              <div
                key={assignment.petId}
                className="rounded-2xl border border-border bg-background-secondary/30 p-4"
              >
                <div className="mb-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <span className="font-semibold text-foreground">
                        {index + 1}. {assignment.petCode}
                      </span>
                      {assignment.petName ? (
                        <span className="text-foreground-muted">{assignment.petName}</span>
                      ) : null}
                      <span className="text-foreground-muted">•</span>
                      <span className="text-foreground-muted">
                        {assignment.serviceNames.join(', ')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="grid gap-1.5">
                    <span className="text-sm font-medium text-foreground">Đồ đi kèm</span>
                    <textarea
                      rows={2}
                      value={assignment.accessories}
                      onChange={(event) =>
                        handleAssignmentChange(assignment.petId, 'accessories', event.target.value)
                      }
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary-500"
                      placeholder="Ví dụ: lồng, dây dắt, khăn..."
                    />
                  </label>

                  <label className="grid gap-1.5">
                    <span className="text-sm font-medium text-foreground">Ghi chú</span>
                    <textarea
                      rows={2}
                      value={assignment.notes}
                      onChange={(event) =>
                        handleAssignmentChange(assignment.petId, 'notes', event.target.value)
                      }
                      className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary-500"
                      placeholder="Ví dụ: nhạy bụng, cần theo dõi thêm..."
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-4 px-6 py-5">
            <label className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">Thời gian check-in</span>
              <input
                type="datetime-local"
                value={checkedInAt}
                onChange={(event) => setCheckedInAt(event.target.value)}
                className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-primary-500"
              />
            </label>

            <label className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">Dự kiến check-out</span>
              <input
                type="datetime-local"
                value={estimatedCheckOut}
                onChange={(event) => {
                  setEstimatedCheckOut(event.target.value);
                  setErrorMessage(null);
                }}
                className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-primary-500"
              />
            </label>

            <label className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">Tiền cọc gợi ý</span>
              <input
                type="text"
                inputMode="numeric"
                value={formatHotelDepositMoneyInput(depositAmountInput)}
                onChange={(event) => {
                  setDepositAmountInput(event.target.value.replace(/\D/g, ''));
                  setErrorMessage(null);
                }}
                className="h-11 rounded-xl border border-border bg-background px-3 text-right text-sm font-semibold text-foreground outline-none transition-colors focus:border-primary-500"
                placeholder={new Intl.NumberFormat('vi-VN').format(suggestedDepositAmount)}
              />
              <span className="text-xs text-foreground-muted">
                Gợi ý: {new Intl.NumberFormat('vi-VN').format(suggestedDepositAmount)}đ
              </span>
            </label>

            <label className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">Hình thức cọc</span>
              <select
                value={paymentMethodId}
                onChange={(event) => {
                  setPaymentMethodId(event.target.value);
                  setErrorMessage(null);
                }}
                className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-primary-500"
              >
                <option value="">Chọn hình thức thu</option>
                {paymentMethods.map((method) => (
                  <option key={method.id} value={method.id}>
                    {method.name}
                  </option>
                ))}
              </select>
            </label>

            {errorMessage ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-600">
                {errorMessage}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-border bg-background-secondary/40 px-6 py-4">
          <button type="button" onClick={onClose} className="btn-outline h-9 px-5">
            Hủy
          </button>
          <button
            type="button"
            className="btn-primary h-9 px-6"
            onClick={() => {
              const depositAmount = parseHotelDepositMoneyInput(depositAmountInput);
              const normalizedAssignments = assignments.map((assignment) => ({
                ...assignment,
                normalizedSlotIndex:
                  assignment.slotIndex === '' ? null : Number(assignment.slotIndex),
              }));

              if (!fromDateTimeLocalValue(checkedInAt)) {
                setErrorMessage('Cần chọn thời gian check-in hợp lệ.');
                return;
              }

              const depositValidationError = getHotelDepositValidationError({
                checkedInAt,
                depositAmountInput,
                paymentMethodId,
              });
              if (depositValidationError) {
                setErrorMessage(depositValidationError);
                return;
              }

              if (
                normalizedAssignments.some((assignment) => assignment.normalizedSlotIndex == null)
              ) {
                setErrorMessage('Hệ thống chưa tìm được ô trống hợp lệ cho ít nhất một pet.');
                return;
              }

              const slotIndexes = normalizedAssignments.map(
                (assignment) => assignment.normalizedSlotIndex as number,
              );
              if (new Set(slotIndexes).size !== slotIndexes.length) {
                setErrorMessage('Các pet trong đơn đang bị trùng ô đặt. Vui lòng kiểm tra lại.');
                return;
              }

              const selectedPaymentMethod =
                depositAmount > 0
                  ? paymentMethods.find((method) => method.id === paymentMethodId)
                  : undefined;
              if (depositAmount > 0 && !selectedPaymentMethod) {
                setErrorMessage('Không tìm thấy hình thức cọc đã chọn.');
                return;
              }

              const sharedEstimatedCheckOut = fromDateTimeLocalValue(estimatedCheckOut);

              onConfirm({
                checkedInAt: fromDateTimeLocalValue(checkedInAt) as string,
                depositAmount,
                paymentMethod: selectedPaymentMethod?.type,
                paymentAccountId: selectedPaymentMethod?.id,
                paymentAccountLabel: selectedPaymentMethod?.name,
                petAssignments: normalizedAssignments.map((assignment) => ({
                  petId: assignment.petId,
                  slotIndex: assignment.normalizedSlotIndex as number,
                  estimatedCheckOut: sharedEstimatedCheckOut,
                  accessories: assignment.accessories.trim() || undefined,
                  notes: assignment.notes.trim() || undefined,
                })),
              });
            }}
          >
            Xác nhận
          </button>
        </div>
      </div>
    </div>
  );
}
