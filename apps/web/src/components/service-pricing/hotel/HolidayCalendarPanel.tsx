'use client';

import * as Popover from '@radix-ui/react-popover';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, Save, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import type { HolidayCalendarDate } from '@/lib/api/pricing.api';
import { cn } from '@/lib/utils';
import {
  formatHolidayRange,
  getMonthTitle,
  parseDateInputValue,
  toDateInputValue,
} from '../shared/pricing-helpers';
import type { HolidayDraft } from '../shared/pricing-types';

function HolidayDateRangeField({
  value,
  onChange,
  disabled,
}: {
  value: { startDate: string; endDate: string };
  onChange: (patch: { startDate: string; endDate: string }) => void;
  disabled?: boolean;
}) {
  const startDate = useMemo(() => parseDateInputValue(value.startDate), [value.startDate]);
  const endDate = useMemo(() => parseDateInputValue(value.endDate), [value.endDate]);
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => startOfMonth(startDate));
  const weekDays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  useEffect(() => {
    setVisibleMonth(startOfMonth(startDate));
  }, [startDate]);

  const applyRange = (nextStart: Date, nextEnd: Date) => {
    onChange({
      startDate: toDateInputValue(nextStart),
      endDate: toDateInputValue(nextEnd),
    });
  };

  const handlePickDate = (pickedDate: Date) => {
    const normalizedDate = new Date(
      pickedDate.getFullYear(),
      pickedDate.getMonth(),
      pickedDate.getDate(),
    );

    if (
      !value.startDate ||
      (value.startDate && value.endDate && value.startDate !== value.endDate)
    ) {
      applyRange(normalizedDate, normalizedDate);
      return;
    }

    const currentStart = parseDateInputValue(value.startDate);
    if (normalizedDate < currentStart) {
      applyRange(normalizedDate, currentStart);
    } else {
      applyRange(currentStart, normalizedDate);
    }
    setOpen(false);
  };

  const handlePickToday = () => {
    const today = new Date();
    const normalizedToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    applyRange(normalizedToday, normalizedToday);
    setVisibleMonth(startOfMonth(normalizedToday));
  };

  const buildCalendarDays = (month: Date) => {
    const monthStart = startOfMonth(month);
    const monthEnd = endOfMonth(month);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const days: Date[] = [];
    let cursor = calendarStart;

    while (cursor <= calendarEnd) {
      days.push(cursor);
      cursor = addDays(cursor, 1);
    }

    return days;
  };

  const renderMonth = (month: Date) => {
    const days = buildCalendarDays(month);
    const hasPendingStart = value.startDate === value.endDate;

    return (
      <div className="w-full max-w-[360px]">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setVisibleMonth((current) => addMonths(current, -1))}
            className="border-border bg-background-base text-foreground-muted hover:text-foreground inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <p className="text-foreground text-lg font-black">{getMonthTitle(month)}</p>
          <button
            type="button"
            onClick={() => setVisibleMonth((current) => addMonths(current, 1))}
            className="border-border bg-background-base text-foreground-muted hover:text-foreground inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weekDays.map((day) => (
            <div
              key={`${month.toISOString()}-${day}`}
              className="text-foreground-muted py-2 text-center text-sm font-semibold"
            >
              {day}
            </div>
          ))}
          {days.map((day) => {
            const inVisibleMonth = isSameMonth(day, month);
            const isStart = isSameDay(day, startDate);
            const isEnd = isSameDay(day, endDate);
            const inRange = hasPendingStart
              ? isStart
              : !isBefore(day, startDate) && !isAfter(day, endDate);

            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => handlePickDate(day)}
                className={cn(
                  'relative h-10 rounded-xl text-sm font-semibold transition-colors',
                  inVisibleMonth ? 'text-foreground' : 'text-foreground-muted/45',
                  inRange ? 'bg-primary-500/12 text-primary-500' : 'hover:bg-background-base',
                  isStart || isEnd ? 'bg-primary-500 hover:bg-primary-500 text-white' : '',
                )}
              >
                {day.getDate()}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div>
        <Popover.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={`${uiButtonSecondaryClass} h-9 w-full justify-between px-3 font-normal`}
          >
            <span className="text-foreground-base truncate font-medium tabular-nums">
              {startDate.toLocaleDateString('vi-VN')} - {endDate.toLocaleDateString('vi-VN')}
            </span>
            <CalendarDays size={16} className="text-primary-600 dark:text-primary-400 shrink-0" />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content
          sideOffset={10}
          align="start"
          className="border-border bg-background-secondary z-50 w-[min(92vw,400px)] rounded-2xl border p-4 shadow-xl"
        >
          <div className="flex justify-center">{renderMonth(visibleMonth)}</div>
          <div className="border-border mt-4 flex items-center justify-between border-t pt-4">
            <button
              type="button"
              onClick={handlePickToday}
              className="text-primary-500 hover:text-primary-400 text-sm font-bold transition-colors"
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="border-border bg-background-base text-foreground inline-flex h-10 items-center justify-center rounded-xl border px-4 text-sm font-bold"
            >
              Xong
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function HolidayCalendarPanel({
  holidays,
  newHoliday,
  editingHolidayId,
  onHolidayDraftChange,
  onSubmitHoliday,
  onCancelEdit,
  onEditHoliday,
  onDeleteHoliday,
  isSavingHoliday,
  canManagePricing,
  canEditPricing = canManagePricing,
}: {
  holidays: HolidayCalendarDate[];
  newHoliday: HolidayDraft;
  editingHolidayId: string | null;
  onHolidayDraftChange: (patch: Partial<HolidayDraft>) => void;
  onSubmitHoliday: () => void;
  onCancelEdit: () => void;
  onEditHoliday: (holiday: HolidayCalendarDate) => void;
  onDeleteHoliday: (id: string) => void;
  isSavingHoliday: boolean;
  canManagePricing: boolean;
  canEditPricing?: boolean;
}) {
  return (
    <FormSection title="Lịch ngày lễ" icon={<CalendarDays size={15} />} className="min-w-0">
      {canEditPricing ? (
        <>
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_180px] md:items-center">
            <HolidayDateRangeField
              value={newHoliday}
              onChange={
                onHolidayDraftChange as (patch: { startDate: string; endDate: string }) => void
              }
              disabled={!canEditPricing}
            />
            <label className="border-input-border bg-input text-foreground-secondary flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium">
              <input
                type="checkbox"
                checked={newHoliday.isRecurring}
                onChange={(event) => onHolidayDraftChange({ isRecurring: event.target.checked })}
                disabled={!canEditPricing}
                className="accent-primary-500 h-4 w-4"
              />
              Lặp lại năm
            </label>
          </div>
          <div className="mt-2">
            <input
              value={newHoliday.name}
              onChange={(event) => onHolidayDraftChange({ name: event.target.value })}
              disabled={!canEditPricing}
              placeholder="Tên kỳ lễ (VD: Tết Nguyên Đán...)"
              className={uiInputClass}
            />
          </div>
          <div className="mt-2 flex gap-2">
            {editingHolidayId ? (
              <button
                type="button"
                onClick={onCancelEdit}
                disabled={isSavingHoliday}
                className={`${uiButtonSecondaryClass} flex-1`}
              >
                Hủy sửa
              </button>
            ) : null}
            <button
              type="button"
              onClick={onSubmitHoliday}
              disabled={isSavingHoliday}
              className={`${uiButtonPrimaryClass} flex-1`}
            >
              {editingHolidayId ? <Save size={14} /> : <Plus size={14} />}
              {editingHolidayId ? 'Lưu kỳ lễ' : 'Thêm kỳ lễ'}
            </button>
          </div>
        </>
      ) : null}

      <div className="custom-scrollbar mt-3 max-h-52 space-y-1.5 overflow-y-auto">
        {holidays.length === 0 ? (
          <p className="border-border text-foreground-muted rounded-xl border border-dashed px-4 py-6 text-center text-[13px]">
            Chưa có kỳ lễ nào trong năm.
          </p>
        ) : (
          holidays.map((holiday) => (
            <div
              key={holiday.id}
              className="border-border bg-background-base flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-foreground-base truncate text-[13px] font-semibold">
                  {holiday.name}
                </p>
                <p className="text-foreground-muted text-xs tabular-nums">
                  {formatHolidayRange(holiday)}
                  {holiday.isRecurring ? ' · Hàng năm' : ''}
                </p>
              </div>
              {canEditPricing ? (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEditHoliday(holiday)}
                    disabled={isSavingHoliday}
                    className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:opacity-50"
                    title="Sửa kỳ lễ"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteHoliday(holiday.id)}
                    disabled={isSavingHoliday}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-rose-500 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
                    title="Xóa kỳ lễ"
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </FormSection>
  );
}
