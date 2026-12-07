'use client';

import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  AlertTriangle,
  ClipboardList,
  HeartPulse,
  LogIn,
  LogOut,
  MessageCircle,
  Pencil,
  PawPrint,
  Printer,
  Save,
  Trash2,
  type LucideIcon,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useAuthorization } from '@/hooks/useAuthorization';
import {
  hotelApi,
  type HotelStay,
  type HotelStayHealthLog,
  type HotelStayOrderItem,
  type UpdateHotelStayDto,
} from '@/lib/api/hotel.api';
import { settingsApi } from '@/lib/api/settings.api';
import { printHotelStay } from '@/lib/hotel-print';
import { formatCurrency } from '@/lib/utils';
import { createActivityQueryMeta } from '@/lib/query/activity-refresh';
import { buildHotelStayCancelNotes, canCancelHotelStayInDialog } from './stay-details-dialog.utils';

interface ChargeLine {
  id?: string;
  label?: string;
  quantityDays?: number;
  unitPrice?: number;
  subtotal?: number;
}

type HotelPricePreviewLike = {
  chargeLines?: ChargeLine[];
  totalDays?: number;
};

interface DisplayPriceLine {
  id?: string;
  label: string;
  quantityDays: number;
  unitPrice: number;
  discount: number;
  subtotal: number;
}

const HALF_DAY_HOURS = 12;
const SHORT_STAY_FULL_DAY_THRESHOLD_HOURS = 3;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

interface BreakdownSnapshot {
  chargeLines?: ChargeLine[];
  extraServices?: ChargeLine[];
  totalDays?: number;
}

interface StayDetailsDialogProps {
  stay?: HotelStay | null;
  actionSlotIndex?: number | null;
  isOpen: boolean;
  onClose: () => void;
}

type ActivityEntry = {
  id: string;
  action?: string | null;
  createdAt?: string | null;
  note?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  details?: Record<string, unknown> | null;
  user?: { fullName?: string | null; username?: string | null } | null;
  performedByUser?: { fullName?: string | null; username?: string | null } | null;
};

type NoteDraft = {
  notes: string;
  petNotes: string;
  accessories: string;
};

type HealthDraft = {
  content: string;
};

type CareLogEntry = {
  id: string;
  content: string;
  createdAt?: string | null;
  actor: string;
  source: 'timeline-note' | 'health-log' | 'stay-note';
};

type StayDateDraft = {
  scheduledCheckIn: string;
  estimatedCheckOut: string;
  checkedInAt: string;
  checkOutActual: string;
};

const EMPTY_NOTE_DRAFT: NoteDraft = {
  notes: '',
  petNotes: '',
  accessories: '',
};

const EMPTY_HEALTH_DRAFT: HealthDraft = {
  content: '',
};

const EMPTY_STAY_DATE_DRAFT: StayDateDraft = {
  scheduledCheckIn: '',
  estimatedCheckOut: '',
  checkedInAt: '',
  checkOutActual: '',
};

const HOTEL_STATUS_META: Record<
  string,
  { label: string; className: string; dotClassName: string }
> = {
  BOOKED: {
    label: 'Đã đặt',
    className: 'border-blue-500/20 bg-blue-500/10 text-blue-600',
    dotClassName: 'bg-blue-500',
  },
  CHECKED_IN: {
    label: 'Đang ở',
    className: 'border-amber-500/20 bg-amber-500/10 text-amber-600',
    dotClassName: 'bg-amber-500',
  },
  CHECKED_OUT: {
    label: 'Đã trả',
    className: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600',
    dotClassName: 'bg-emerald-500',
  },
  CANCELLED: {
    label: 'Đã hủy',
    className: 'border-error/20 bg-error/10 text-error',
    dotClassName: 'bg-error',
  },
};

const PAYMENT_STATUS_META: Record<string, { label: string; className: string }> = {
  UNPAID: {
    label: 'Chưa thanh toán',
    className: 'border-rose-500/20 bg-rose-500/10 text-rose-600',
  },
  PARTIAL: {
    label: 'Thanh toán một phần',
    className: 'border-amber-500/20 bg-amber-500/10 text-amber-600',
  },
  PAID: {
    label: 'Đã thanh toán',
    className: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600',
  },
  COMPLETED: {
    label: 'Hoàn tất',
    className: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600',
  },
};

const ACTIVITY_LABELS: Record<string, string> = {
  HOTEL_STAY_CREATED: 'Tạo lưu trú',
  HOTEL_STAY_UPDATED: 'Cập nhật lưu trú',
  HOTEL_STAY_CHECKED_IN: 'Nhận phòng',
  HOTEL_STAY_CHECKED_OUT: 'Trả phòng',
  HOTEL_STAY_CANCELLED: 'Hủy lưu trú',
  HOTEL_STAY_HEALTH_LOG_CREATED: 'Ghi nhận sức khỏe',
  HOTEL_STAY_NOTE_CREATED: 'Cập nhật ghi chú & sức khỏe',
};

function getBreakdownChargeLines(stay: {
  chargeLines?: ChargeLine[];
  breakdownSnapshot?: BreakdownSnapshot | null;
}): ChargeLine[] {
  if (Array.isArray(stay?.chargeLines) && stay.chargeLines.length > 0) {
    return stay.chargeLines;
  }

  const snapshot = stay?.breakdownSnapshot;
  return Array.isArray(snapshot?.chargeLines) ? snapshot.chargeLines : [];
}

function getBreakdownExtraServiceLines(
  stay: { breakdownSnapshot?: BreakdownSnapshot | null } | null,
): ChargeLine[] {
  const snapshot = stay?.breakdownSnapshot;
  return Array.isArray(snapshot?.extraServices) ? snapshot.extraServices : [];
}

function getStayOrderItems(stay: HotelStay | null): HotelStayOrderItem[] {
  return Array.isArray(stay?.orderItems) ? stay.orderItems : [];
}

function getDisplayPriceLines(
  stay: HotelStay | null,
  currentPreview?: HotelPricePreviewLike | null,
): DisplayPriceLine[] {
  if (!stay) return [];

  const currentChargeLines = Array.isArray(currentPreview?.chargeLines)
    ? currentPreview.chargeLines
    : [];
  if (currentChargeLines.length > 0) {
    return currentChargeLines.map((line, index) => ({
      id: line.id ?? `${line.label ?? 'hotel-current'}-${index}`,
      label: String(line.label ?? 'Hotel'),
      quantityDays: Number(line.quantityDays ?? 0),
      unitPrice: Number(line.unitPrice ?? 0),
      discount: 0,
      subtotal: Number(line.subtotal ?? 0),
    }));
  }

  // Prefer chargeLines — they have accurate quantityDays and per-day unitPrice.
  // orderItems from POS store quantity=1 and unitPrice=line total, which is wrong for display.
  const chargeLines = getBreakdownChargeLines(stay);
  if (chargeLines.length > 0) {
    return chargeLines.map((line, index) => ({
      id: line.id ?? `${line.label ?? 'hotel'}-${index}`,
      label: String(line.label ?? 'Hotel'),
      quantityDays: Number(line.quantityDays ?? 0),
      unitPrice: Number(line.unitPrice ?? 0),
      discount: 0,
      subtotal: Number(line.subtotal ?? 0),
    }));
  }

  // Fallback to orderItems only when no chargeLines exist
  const orderItems = getStayOrderItems(stay);
  if (orderItems.length > 0) {
    return orderItems.map((item) => ({
      id: item.id,
      label: item.description || 'Hotel',
      quantityDays: Number(item.quantity ?? 0),
      unitPrice: Number(item.unitPrice ?? 0),
      discount: Number(item.discountItem ?? 0),
      subtotal: Number(item.subtotal ?? 0),
    }));
  }

  return [];
}

function getDisplayExtraServiceLines(stay: HotelStay | null): DisplayPriceLine[] {
  const extraOrderItems = getStayOrderItems(stay).filter(
    (item) => (item.pricingSnapshot as any)?.serviceRole === 'EXTRA',
  );
  if (extraOrderItems.length > 0) {
    return extraOrderItems.map((item) => ({
      id: item.id,
      label: item.description || 'Dịch vụ phụ',
      quantityDays: Number(item.quantity ?? 1),
      unitPrice: Number(item.unitPrice ?? 0),
      discount: Number(item.discountItem ?? 0),
      subtotal: Number(
        item.subtotal ??
          Number(item.unitPrice ?? 0) * Number(item.quantity ?? 1) - Number(item.discountItem ?? 0),
      ),
    }));
  }

  return getBreakdownExtraServiceLines(stay).map((line, index) => ({
    id: line.id ?? `${line.label ?? 'hotel-extra'}-${index}`,
    label: String(line.label ?? 'Dịch vụ phụ'),
    quantityDays: Number(line.quantityDays ?? 1),
    unitPrice: Number(line.unitPrice ?? 0),
    discount: 0,
    subtotal: Number(line.subtotal ?? 0),
  }));
}

function getSnapshotNumber(
  source: BreakdownSnapshot | null | undefined,
  key: keyof BreakdownSnapshot,
): number | null {
  if (!source) return null;

  const value = source[key];
  return typeof value === 'number' ? value : null;
}

function toMoney(value: number | null | undefined) {
  return formatCurrency(Number(value ?? 0));
}

function toPositiveNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getSnapshotWeight(stay: HotelStay | null) {
  const sources = [
    stay?.pricingSnapshot,
    stay?.breakdownSnapshot,
    ...getBreakdownChargeLines(stay as any).map((line) => (line as any).pricingSnapshot),
  ].filter(Boolean);

  for (const source of sources) {
    const directWeight = toPositiveNumber((source as any)?.weight);
    if (directWeight != null) return directWeight;

    const nestedWeight = toPositiveNumber((source as any)?.weightAtPricing);
    if (nestedWeight != null) return nestedWeight;
  }

  return null;
}

function getStayDisplayWeight(stay: HotelStay | null) {
  return (
    toPositiveNumber(stay?.pet?.weight) ??
    toPositiveNumber(stay?.weightAtBooking) ??
    getSnapshotWeight(stay)
  );
}

function formatWeightLabel(weight: number | null) {
  if (weight == null) return null;
  return `${String(weight).replace('.', ',')}kg`;
}

function normalizeZaloPhone(value?: string | null) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('84')) return digits;
  if (digits.startsWith('0')) return `84${digits.slice(1)}`;
  return digits;
}

function formatStayDate(value?: string | null) {
  if (!value) return '---';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '---';

  return format(date, 'dd/MM/yyyy HH:mm');
}

function toDateTimeLocalValue(value?: string | null) {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function fromDateTimeLocalValue(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function getStatusLabel(status?: string | null) {
  if (!status) return '---';
  return HOTEL_STATUS_META[status]?.label ?? status;
}

function getPaymentStatusLabel(status?: string | null) {
  if (!status) return '---';
  return PAYMENT_STATUS_META[status]?.label ?? status;
}

function getCareModeLabel(stay: HotelStay | null) {
  return stay ? 'Lưu trú' : '---';
}

function getActionLabel(action?: string | null) {
  if (!action) return 'Thao tác';
  return ACTIVITY_LABELS[action] ?? action;
}

function buildHistorySummary(entry: ActivityEntry) {
  const actorName =
    entry.user?.fullName ??
    entry.user?.username ??
    entry.performedByUser?.fullName ??
    entry.performedByUser?.username ??
    'Chưa xác định';
  const statusLabel =
    entry.fromStatus || entry.toStatus
      ? [
          entry.fromStatus ? getStatusLabel(entry.fromStatus) : null,
          entry.toStatus ? `→ ${getStatusLabel(entry.toStatus)}` : null,
        ]
          .filter(Boolean)
          .join(' ')
      : null;
  const details = entry.details ?? null;
  const detailSummary = details
    ? [
        typeof details.previousStatus === 'string' ? getStatusLabel(details.previousStatus) : null,
        typeof details.nextStatus === 'string' ? `→ ${getStatusLabel(details.nextStatus)}` : null,
        typeof details.totalPrice === 'number' ? `Tổng ${toMoney(details.totalPrice)}` : null,
        typeof details.note === 'string' ? details.note : null,
      ]
        .filter(Boolean)
        .join(' • ')
    : null;

  return [actorName, statusLabel, entry.note, detailSummary].filter(Boolean).join(' • ');
}

function getFallbackTimeline(stay: HotelStay | null): ActivityEntry[] {
  const timeline = (stay as (HotelStay & { timeline?: ActivityEntry[] }) | null)?.timeline;
  return Array.isArray(timeline) ? timeline : [];
}

function autoResizeTextArea(element: HTMLTextAreaElement) {
  element.style.height = 'auto';
  element.style.height = `${Math.max(40, element.scrollHeight)}px`;
}

function getActivityActor(entry: ActivityEntry) {
  return (
    entry.user?.fullName ??
    entry.user?.username ??
    entry.performedByUser?.fullName ??
    entry.performedByUser?.username ??
    'Nhân viên'
  );
}

function getStayCareEntries(
  stay: HotelStay | null,
  healthLogs: HotelStayHealthLog[],
  fallbackNote: string,
): CareLogEntry[] {
  if (!stay) return [];

  const timeline = getFallbackTimeline(stay);
  const noteEntries: CareLogEntry[] = timeline
    .filter((entry) => {
      const action = String(entry.action ?? '').toLowerCase();
      return (
        Boolean(entry.note?.trim()) &&
        (action.includes('ghi chú') || action.includes('ghi chú') || action.includes('note'))
      );
    })
    .map((entry) => ({
      id: entry.id,
      content: entry.note?.trim() ?? '',
      createdAt: entry.createdAt,
      actor: getActivityActor(entry),
      source: 'timeline-note',
    }));

  const healthEntries: CareLogEntry[] = healthLogs.map((log) => ({
    id: log.id,
    content: log.content,
    source: 'health-log',
    createdAt: log.createdAt,
    actor: log.performedByUser?.fullName ?? log.performedByUser?.username ?? 'Nhân viên',
  }));

  const entries = [...noteEntries, ...healthEntries].sort((a, b) => {
    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bTime - aTime;
  });

  if (entries.length > 0) return entries;
  if (!fallbackNote.trim()) return [];

  return [
    {
      id: `${stay.id}-current-note`,
      content: fallbackNote,
      source: 'stay-note',
      createdAt: stay.updatedAt ?? stay.createdAt,
      actor: stay.createdBy?.fullName ?? stay.createdBy?.username ?? 'Nhân viên',
    },
  ];
}

function getActualCheckIn(stay: HotelStay | null) {
  if (!stay || stay.status === 'BOOKED') return null;
  return stay.checkedInAt ?? stay.checkIn ?? null;
}

function getActualCheckOut(stay: HotelStay | null) {
  if (!stay || stay.status !== 'CHECKED_OUT') return null;
  return stay.checkOutActual ?? stay.checkOut ?? null;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_IN_MS);
}

function getChargeUnitsForSegment(start: Date, end: Date) {
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;

  const hours = diffMs / (1000 * 60 * 60);
  return hours <= HALF_DAY_HOURS ? 0.5 : 1;
}

function getChargeUnitsForShortStay(start: Date, end: Date) {
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;

  const hours = diffMs / (1000 * 60 * 60);
  return hours < SHORT_STAY_FULL_DAY_THRESHOLD_HOURS ? 0.5 : 1;
}

function calculateHotelChargeUnits(checkInValue?: string | null, checkOutValue?: string | null) {
  if (!checkInValue) return null;

  const start = new Date(checkInValue);
  const end = checkOutValue ? new Date(checkOutValue) : new Date();
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end.getTime() < start.getTime()
  ) {
    return null;
  }

  const totalDurationMs = end.getTime() - start.getTime();
  if (totalDurationMs < DAY_IN_MS) {
    return getChargeUnitsForShortStay(start, end);
  }

  let total = 0;
  let cursor = startOfDay(start);
  while (cursor < end) {
    const nextDay = addDays(cursor, 1);
    const segmentStart = start > cursor ? start : cursor;
    const segmentEnd = end < nextDay ? end : nextDay;
    total += getChargeUnitsForSegment(segmentStart, segmentEnd);
    cursor = nextDay;
  }

  return Math.round(total * 10) / 10;
}

function calculateStayDurationDays(stay: HotelStay | null) {
  if (!stay) return null;
  const startValue = getActualCheckIn(stay) ?? stay.checkIn;
  const endValue = getActualCheckOut(stay);
  return calculateHotelChargeUnits(startValue, endValue);
}

function getStayDateDraft(stay: HotelStay | null): StayDateDraft {
  if (!stay) return EMPTY_STAY_DATE_DRAFT;

  return {
    scheduledCheckIn: toDateTimeLocalValue(stay.checkIn),
    estimatedCheckOut: toDateTimeLocalValue(stay.estimatedCheckOut),
    checkedInAt: toDateTimeLocalValue(getActualCheckIn(stay)),
    checkOutActual: toDateTimeLocalValue(getActualCheckOut(stay)),
  };
}

function getStayDateSource(stay: HotelStay | null, draft = getStayDateDraft(stay)) {
  if (!stay) return '';
  return `${stay.id}:${stay.updatedAt}:${draft.scheduledCheckIn}:${draft.estimatedCheckOut}:${draft.checkedInAt}:${draft.checkOutActual}`;
}

function buildStayDatePayload(stay: HotelStay, draft: StayDateDraft): UpdateHotelStayDto {
  const payload: UpdateHotelStayDto = {};
  const scheduledCheckIn = fromDateTimeLocalValue(draft.scheduledCheckIn);
  const estimatedCheckOut = fromDateTimeLocalValue(draft.estimatedCheckOut);
  const checkedInAt = fromDateTimeLocalValue(draft.checkedInAt);
  const checkOutActual = fromDateTimeLocalValue(draft.checkOutActual);

  if (scheduledCheckIn) payload.checkIn = scheduledCheckIn;
  if (estimatedCheckOut) payload.estimatedCheckOut = estimatedCheckOut;

  if (stay.status !== 'BOOKED' && checkedInAt) {
    payload.checkedInAt = checkedInAt;
  }

  if (stay.status === 'CHECKED_OUT' && checkOutActual) {
    payload.checkOutActual = checkOutActual;
  }

  return payload;
}

function HotelStatusBadge({ status }: { status?: string | null }) {
  const meta = status ? HOTEL_STATUS_META[status] : null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta?.className ?? 'border-border bg-background-secondary text-foreground-muted'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta?.dotClassName ?? 'bg-foreground-muted'}`} />
      {getStatusLabel(status)}
    </span>
  );
}

function PaymentStatusBadge({ status }: { status?: string | null }) {
  const meta = status ? PAYMENT_STATUS_META[status] : null;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${meta?.className ?? 'border-border bg-background-secondary text-foreground-muted'}`}
    >
      {getPaymentStatusLabel(status)}
    </span>
  );
}

function CareModeBadge({ stay }: { stay: HotelStay | null }) {
  return (
    <span className="border-border bg-background-secondary text-foreground-muted inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold">
      {getCareModeLabel(stay)}
    </span>
  );
}

function SectionTitle({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <div className="text-foreground-muted flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em]">
      <Icon size={14} />
      {title}
    </div>
  );
}

function InfoPanel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`border-border bg-card/80 rounded-2xl border p-4 ${className}`}>
      {children}
    </section>
  );
}

function InfoItem({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="border-border/60 bg-background-secondary/60 rounded-xl border px-3 py-2.5">
      <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-[0.12em]">
        {label}
      </div>
      <div className={`text-foreground mt-1 text-sm font-medium ${mono ? 'font-mono' : ''}`}>
        {value || '---'}
      </div>
    </div>
  );
}

function InlineInfoLine({
  label,
  value,
  action,
}: {
  label: string;
  value: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <p className="text-foreground-muted min-w-0">
        <span className="text-foreground-muted font-semibold">{label}: </span>
        <span className="text-foreground font-semibold">{value || '---'}</span>
      </p>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

function PhoneLine({ label, phone }: { label: string; phone?: string | null }) {
  const zaloPhone = normalizeZaloPhone(phone);

  return (
    <p className="text-foreground-muted mt-1 flex items-center gap-2 text-sm">
      <span>{label}:</span>
      <span className="text-foreground font-medium">{phone || 'Không có SĐT'}</span>
      {zaloPhone ? (
        <a
          href={`https://zalo.me/${zaloPhone}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Mở Zalo ${phone}`}
          className="border-primary-500/20 bg-primary-500/10 text-primary-500 hover:bg-primary-500/15 inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors"
        >
          <MessageCircle size={13} />
        </a>
      ) : null}
    </p>
  );
}

function CareLogList({
  entries,
  isLoading,
  canUpdate = false,
  onEditStayNote,
  onDeleteStayNote,
}: {
  entries: CareLogEntry[];
  isLoading?: boolean;
  canUpdate?: boolean;
  onEditStayNote?: (entry: CareLogEntry) => void;
  onDeleteStayNote?: (entry: CareLogEntry) => void;
}) {
  if (isLoading) {
    return (
      <div className="border-border/60 text-foreground-muted rounded-xl border px-4 py-5 text-center text-sm">
        Đang tải ghi chú & sức khỏe...
      </div>
    );
  }

  if (!entries.length) {
    return (
      <div className="border-border text-foreground-muted rounded-xl border border-dashed px-4 py-5 text-center text-sm">
        Chưa có ghi chú hoặc cập nhật sức khỏe.
      </div>
    );
  }

  return (
    <div className="border-border/60 min-w-0 overflow-x-auto rounded-xl border">
      <div className="min-w-[520px]">
        <div className="border-border/60 bg-background-tertiary text-foreground-secondary grid grid-cols-[minmax(0,1fr)_120px_130px_64px] gap-3 border-b px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider">
          <div>Nội dung</div>
          <div>NV cập nhật</div>
          <div>Thời gian</div>
          <div className="text-right">Thao tác</div>
        </div>
        <div className="divide-border/60 bg-background-base divide-y">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="grid grid-cols-[minmax(0,1fr)_120px_130px_64px] items-center gap-3 px-3.5 py-2 text-[13px]"
            >
              <div className="text-foreground-base min-w-0 whitespace-pre-wrap leading-5">
                {entry.content}
              </div>
              <div className="text-foreground-base min-w-0 truncate font-medium">{entry.actor}</div>
              <div className="text-foreground-muted whitespace-nowrap tabular-nums">
                {formatStayDate(entry.createdAt)}
              </div>
              <div className="flex justify-end gap-1">
                {canUpdate && (entry.source === 'stay-note' || entry.source === 'health-log') ? (
                  <>
                    <button
                      type="button"
                      title="Sửa ghi chú"
                      onClick={() => onEditStayNote?.(entry)}
                      className="text-foreground-muted hover:bg-primary-500/10 hover:text-primary-600 inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      title="Xóa ghi chú"
                      onClick={() => onDeleteStayNote?.(entry)}
                      className="text-foreground-muted hover:bg-error/10 hover:text-error inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function HistorySection({
  activities,
  isLoading,
}: {
  activities: ActivityEntry[];
  isLoading?: boolean;
}) {
  return (
    <div className="custom-scrollbar space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
      <InfoPanel>
        <div className="mb-4 flex items-center justify-between gap-3">
          <SectionTitle icon={ClipboardList} title="Lịch sử thao tác" />
          {isLoading ? <span className="text-foreground-muted text-xs">Đang tải...</span> : null}
        </div>

        {activities.length > 0 ? (
          <div className="space-y-4">
            {activities.map((entry, index) => (
              <div key={entry.id} className="grid grid-cols-[16px_1fr] gap-4">
                <div className="flex flex-col items-center">
                  <span className="bg-primary-500 ring-primary-500/10 mt-1.5 h-2 w-2 rounded-full ring-4" />
                  {index < activities.length - 1 ? (
                    <span className="bg-border/60 mt-2 h-full w-px" />
                  ) : null}
                </div>
                <div className="border-border/40 bg-background-base hover:bg-primary-500/4 rounded-xl border px-3.5 py-3 transition-colors duration-150">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-primary-400 truncate text-sm font-semibold">
                      {getActionLabel(entry.action)}
                    </div>
                    <div className="text-foreground-muted shrink-0 whitespace-nowrap text-[11px]">
                      {formatStayDate(entry.createdAt)}
                    </div>
                  </div>
                  <div className="text-foreground-muted mt-1 line-clamp-2 text-xs leading-5">
                    {buildHistorySummary(entry) || 'Không có thêm thông tin'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="border-border text-foreground-muted rounded-xl border border-dashed px-4 py-5 text-center text-sm">
            Chưa có lịch sử thao tác cho lưu trú này.
          </div>
        )}
      </InfoPanel>
    </div>
  );
}

function CancelStayNotesModal({
  isOpen,
  stay,
  isPending,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  stay: HotelStay | null;
  isPending?: boolean;
  onClose: () => void;
  onConfirm: (notes: string) => void;
}) {
  const [note, setNote] = useState('');

  useEffect(() => {
    if (isOpen) setNote('');
  }, [isOpen]);

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      title="Hủy phiếu lưu trú"
      description={
        stay?.petName ? (
          <>
            Thú cưng: <span className="text-foreground-base font-semibold">{stay.petName}</span>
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
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className={uiButtonSecondaryClass}
          >
            Quay lại
          </button>
          <button
            type="button"
            onClick={() => onConfirm(note)}
            disabled={isPending}
            className={uiButtonDangerClass}
          >
            {isPending ? 'Đang hủy...' : 'Xác nhận hủy'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <FormField label="Lý do hủy (tùy chọn)" htmlFor="hotel-cancel-stay-reason">
          <textarea
            id="hotel-cancel-stay-reason"
            autoFocus
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="VD: Khách báo hủy, thú cưng bị bệnh..."
            className={`${uiTextareaClass} resize-none`}
          />
        </FormField>
        <p className="text-foreground-muted text-[11.5px] leading-snug">
          Phiếu sẽ chuyển sang trạng thái <span className="text-error font-semibold">Đã hủy</span>.
          Lý do sẽ được lưu vào ghi chú và lịch sử thao tác.
        </p>
      </div>
    </AppDialog>
  );
}

export default function StayDetailsDialog({
  stay: currentStay,
  actionSlotIndex,
  isOpen,
  onClose,
}: StayDetailsDialogProps) {
  const queryClient = useQueryClient();
  const { hasPermission, hasAnyPermission, hasRole } = useAuthorization();
  const canCheckout = hasPermission('hotel.checkout');
  const canCheckIn = hasAnyPermission(['hotel.create', 'hotel.checkin']);
  const canUpdateHotel = hasPermission('hotel.update');
  const canReadOrders = hasAnyPermission(['order.read.all', 'order.read.assigned']);
  const stayId = currentStay?.id;
  const [activeTab, setActiveTab] = useState<'info' | 'history'>('info');
  const [noteDraft, setNoteDraft] = useState<NoteDraft>(EMPTY_NOTE_DRAFT);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('info');
    }
  }, [isOpen, stayId]);
  const [noteDraftSource, setNoteDraftSource] = useState('');
  const [careDraft, setCareDraft] = useState<HealthDraft>(EMPTY_HEALTH_DRAFT);
  const [dateDraft, setDateDraft] = useState<StayDateDraft>(EMPTY_STAY_DATE_DRAFT);
  const [dateDraftSource, setDateDraftSource] = useState('');
  const [isEditingStayDates, setIsEditingStayDates] = useState(false);
  const [isEditingAccessories, setIsEditingAccessories] = useState(false);
  const [isAddingCareLog, setIsAddingCareLog] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [editingStayNoteEntryId, setEditingStayNoteEntryId] = useState<string | null>(null);
  const [editingCareEntrySource, setEditingCareEntrySource] = useState<
    CareLogEntry['source'] | null
  >(null);
  const [careLogDeleteTarget, setCareLogDeleteTarget] = useState<CareLogEntry | null>(null);
  const syncedCurrentPriceKeyRef = useRef<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['hotel-stay', stayId],
    queryFn: () => hotelApi.getStay(stayId as string),
    enabled: isOpen && Boolean(stayId),
    retry: false,
    placeholderData: currentStay ?? undefined,
  });

  const timelineQuery = useQuery({
    queryKey: ['hotel-stay-timeline', stayId],
    queryFn: () => hotelApi.getStayTimeline(stayId as string),
    enabled: isOpen && Boolean(stayId),
    retry: false,
  });

  const healthLogsQuery = useQuery({
    queryKey: ['hotel-stay-health-logs', stayId],
    queryFn: () => hotelApi.getStayHealthLogs(stayId as string),
    enabled: isOpen && Boolean(stayId),
    retry: false,
  });

  const printTemplateQuery = useQuery({
    queryKey: ['settings.print-templates', 'hotel_receipt_k80'],
    queryFn: () => settingsApi.getPrintTemplateByType('hotel_receipt_k80'),
    enabled: isOpen && Boolean(stayId),
    retry: false,
  });

  const printConfigQuery = useQuery({
    queryKey: ['settings', 'configs', 'print-shop'],
    queryFn: () => settingsApi.getConfigs(['shopName', 'shopAddress', 'shopPhone']),
    enabled: isOpen && Boolean(stayId),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const stay = detailQuery.data ?? currentStay ?? null;
  const displayWeight = getStayDisplayWeight(stay);
  const weightLabel = formatWeightLabel(displayWeight);
  const actualCheckIn = getActualCheckIn(stay);
  const actualCheckOut = getActualCheckOut(stay);
  const currentPricingSpecies = stay?.pet?.species;
  const currentPricingWeight = displayWeight;
  const canFetchCurrentPreview =
    isOpen &&
    stay?.status === 'CHECKED_IN' &&
    Boolean(actualCheckIn && currentPricingSpecies && Number(currentPricingWeight) > 0);
  const currentPriceQuery = useQuery({
    queryKey: [
      'hotel-current-price',
      stay?.id,
      actualCheckIn,
      currentPricingSpecies,
      currentPricingWeight,
      stay?.branchId,
      stay?.rateTableId,
    ],
    queryFn: () =>
      hotelApi.calculatePrice({
        checkIn: actualCheckIn as string,
        checkOut: new Date().toISOString(),
        species: currentPricingSpecies as string,
        weight: Number(currentPricingWeight),
        ...(stay?.branchId ? { branchId: stay.branchId } : {}),
        ...(stay?.rateTableId ? { rateTableId: stay.rateTableId } : {}),
      }),
    enabled: canFetchCurrentPreview,
    retry: false,
    meta: createActivityQueryMeta(60_000),
  });
  const currentPreview = stay?.status === 'CHECKED_IN' ? currentPriceQuery.data : null;
  const priceLines = getDisplayPriceLines(stay, currentPreview);
  const extraServiceLines = getDisplayExtraServiceLines(stay);
  const snapshotTotalDays = stay
    ? getSnapshotNumber(stay.breakdownSnapshot as BreakdownSnapshot | null, 'totalDays')
    : null;
  const totalDays =
    snapshotTotalDays ??
    priceLines.reduce(
      (sum: number, line: DisplayPriceLine) => sum + Number(line.quantityDays ?? 0),
      0,
    );
  const customer = stay?.customer ?? stay?.pet?.customer ?? stay?.receiver ?? null;
  const primaryPhone = customer?.phone ?? null;
  // Prioritize stay-level secondaryPhone (stored directly on hotel stay)
  const staySecondaryPhone = stay?.secondaryPhone ?? null;
  const rawCustomerSecondaryPhone =
    customer && 'representativePhone' in customer ? customer.representativePhone : null;
  const customerSecondaryPhone =
    typeof rawCustomerSecondaryPhone === 'string' ? rawCustomerSecondaryPhone : null;
  const secondaryPhone = staySecondaryPhone
    ? staySecondaryPhone
    : customerSecondaryPhone && customerSecondaryPhone !== primaryPhone
      ? customerSecondaryPhone
      : stay?.receiver?.phone && stay.receiver.phone !== primaryPhone
        ? stay.receiver.phone
        : null;

  // Inline edit state for secondary phone
  const [isEditingSecondaryPhone, setIsEditingSecondaryPhone] = useState(false);
  const [secondaryPhoneDraft, setSecondaryPhoneDraft] = useState(secondaryPhone ?? '');
  const secondaryPhoneInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditingSecondaryPhone) {
      setSecondaryPhoneDraft(secondaryPhone ?? '');
    }
  }, [secondaryPhone, isEditingSecondaryPhone]);

  useEffect(() => {
    if (isEditingSecondaryPhone && secondaryPhoneInputRef.current) {
      secondaryPhoneInputRef.current.focus();
    }
  }, [isEditingSecondaryPhone]);

  const saveSecondaryPhoneMutation = useMutation({
    mutationFn: (phone: string) =>
      hotelApi.updateStay(stay?.id as string, {
        secondaryPhone: phone.trim() || '',
      }),
    onSuccess: (updatedStay) => {
      setIsEditingSecondaryPhone(false);
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', updatedStay.id] });
      toast.success('Đã lưu SĐT phụ');
    },
    onError: () => {
      toast.error('Không lưu được SĐT phụ');
    },
  });

  const handleSaveSecondaryPhone = useCallback(() => {
    if (!stay?.id) return;
    saveSecondaryPhoneMutation.mutate(secondaryPhoneDraft);
  }, [stay?.id, secondaryPhoneDraft, saveSecondaryPhoneMutation]);
  const petName = stay?.petName || stay?.pet?.name || 'Chi tiết lưu trú';
  const petCode = stay?.pet?.petCode || stay?.pet?.id || stay?.petId || '---';
  const petDescription = [stay?.pet?.breed, stay?.pet?.species].filter(Boolean).join(' • ');
  const paymentStatus = stay?.order?.paymentStatus ?? stay?.paymentStatus;
  const activities = timelineQuery.data?.activities ?? getFallbackTimeline(stay);
  const customerId = customer?.id ?? stay?.customerId ?? stay?.pet?.customer?.id;
  const petId = stay?.pet?.id ?? stay?.petId;
  const currentDateDraft = getStayDateDraft(stay);
  const dateSource = getStayDateSource(stay, currentDateDraft);
  const stayDatesChanged =
    Boolean(stay) &&
    (dateDraft.scheduledCheckIn !== currentDateDraft.scheduledCheckIn ||
      dateDraft.estimatedCheckOut !== currentDateDraft.estimatedCheckOut ||
      dateDraft.checkedInAt !== currentDateDraft.checkedInAt ||
      dateDraft.checkOutActual !== currentDateDraft.checkOutActual);
  const canEditStayDates =
    Boolean(stay) &&
    canUpdateHotel &&
    hasRole(['SUPER_ADMIN', 'ADMIN']) &&
    stay?.status !== 'CANCELLED';
  const canShowCheckIn = stay?.status === 'BOOKED' && actionSlotIndex != null;
  const canShowCancel = canCancelHotelStayInDialog({
    status: stay?.status,
    canUpdate: canUpdateHotel,
  });
  const displayTotalDays =
    Number(currentPreview?.totalDays ?? 0) > 0
      ? Number(currentPreview?.totalDays)
      : (calculateStayDurationDays(stay) ?? totalDays);
  const displayedPriceLines =
    !currentPreview &&
    stay?.status === 'CHECKED_IN' &&
    priceLines.length === 1 &&
    displayTotalDays > 0
      ? priceLines.map((line) => ({
          ...line,
          quantityDays: displayTotalDays,
          subtotal: Math.max(0, displayTotalDays * line.unitPrice - line.discount),
        }))
      : priceLines;
  const syncCurrentPriceMutation = useMutation({
    mutationFn: (payload: { stayId: string; totalPrice: number; dailyRate: number }) =>
      hotelApi.updateStay(payload.stayId, {
        totalPrice: payload.totalPrice,
        dailyRate: payload.dailyRate,
      }),
    onSuccess: (updatedStay) => {
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', updatedStay.id] });
      if (updatedStay.orderId) {
        queryClient.invalidateQueries({ queryKey: ['orders'] });
        queryClient.invalidateQueries({ queryKey: ['order', updatedStay.orderId] });
      }
    },
  });
  const accessoryText = stay?.accessories ?? '';
  const careEntries = getStayCareEntries(stay, healthLogsQuery.data ?? [], stay?.notes ?? '');
  const noteSource = stay ? `${stay.id}:${stay.updatedAt}:${accessoryText}` : '';
  const notesChanged = Boolean(stay) && noteDraft.accessories !== accessoryText;

  useEffect(() => {
    if (!stay || noteDraftSource === noteSource || (noteDraftSource && notesChanged)) return;

    setNoteDraft({
      notes: '',
      petNotes: '',
      accessories: accessoryText,
    });
    setNoteDraftSource(noteSource);
  }, [accessoryText, noteDraftSource, noteSource, notesChanged, stay]);

  useEffect(() => {
    if (!stay || dateDraftSource === dateSource || (dateDraftSource && stayDatesChanged)) return;

    setDateDraft(currentDateDraft);
    setDateDraftSource(dateSource);
  }, [currentDateDraft, dateDraftSource, dateSource, stay, stayDatesChanged]);

  useEffect(() => {
    if (!isOpen || !stay?.id || stay.status !== 'CHECKED_IN' || !currentPreview) return;
    if (syncCurrentPriceMutation.isPending) return;

    const nextTotalPrice = Number(currentPreview.totalPrice ?? 0);
    const nextTotalDays = Number(currentPreview.totalDays ?? 0);
    const currentStoredPrice = Number(stay.totalPrice ?? 0);
    const currentStoredDays = Number(snapshotTotalDays ?? 0);
    if (nextTotalPrice <= 0 || nextTotalDays <= 0) return;
    if (
      Math.abs(nextTotalPrice - currentStoredPrice) < 1 &&
      Math.abs(nextTotalDays - currentStoredDays) < 0.01
    )
      return;

    const syncKey = `${stay.id}:${nextTotalPrice}:${nextTotalDays}`;
    if (syncedCurrentPriceKeyRef.current === syncKey) return;

    syncedCurrentPriceKeyRef.current = syncKey;
    syncCurrentPriceMutation.mutate({
      stayId: stay.id,
      totalPrice: nextTotalPrice,
      dailyRate: Number(currentPreview.averageDailyRate ?? 0),
    });
  }, [currentPreview, isOpen, snapshotTotalDays, stay, syncCurrentPriceMutation]);

  const saveAccessoriesMutation = useMutation({
    mutationFn: () =>
      hotelApi.updateStay(stay?.id as string, {
        accessories: noteDraft.accessories,
      }),
    onSuccess: (updatedStay) => {
      setNoteDraft({
        notes: '',
        petNotes: '',
        accessories: updatedStay.accessories ?? '',
      });
      setNoteDraftSource(
        `${updatedStay.id}:${updatedStay.updatedAt}:${updatedStay.accessories ?? ''}`,
      );
      setIsEditingAccessories(false);
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', updatedStay.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline', updatedStay.id] });
      toast.success('Đã lưu đồ đi kèm');
    },
    onError: () => {
      toast.error('Không lưu được đồ đi kèm');
    },
  });

  const saveStayDatesMutation = useMutation({
    mutationFn: () => {
      if (!stay) throw new Error('Không tìm thấy lưu trú');
      return hotelApi.updateStay(stay.id, buildStayDatePayload(stay, dateDraft));
    },
    onSuccess: (updatedStay) => {
      const nextDateDraft = getStayDateDraft(updatedStay);
      setDateDraft(nextDateDraft);
      setDateDraftSource(getStayDateSource(updatedStay, nextDateDraft));
      setIsEditingStayDates(false);
      queryClient.invalidateQueries({ queryKey: ['cages'] });
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', updatedStay.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline', updatedStay.id] });
      toast.success('Đã lưu mốc thời gian lưu trú');
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu mốc thời gian');
    },
  });

  const saveCareLogMutation = useMutation<unknown, unknown, void>({
    mutationFn: () =>
      editingCareEntrySource === 'health-log' && editingStayNoteEntryId
        ? hotelApi.updateStayHealthLog(stay?.id as string, editingStayNoteEntryId, {
            content: careDraft.content.trim(),
          })
        : hotelApi.updateStay(stay?.id as string, {
            notes: careDraft.content.trim(),
          }),
    onSuccess: () => {
      if (stay?.id && editingCareEntrySource === 'stay-note') {
        queryClient.setQueryData<HotelStay>(['hotel-stay', stay.id], (current) =>
          current ? { ...current, notes: careDraft.content.trim() } : current,
        );
      }
      if (stay?.id && editingCareEntrySource === 'health-log' && editingStayNoteEntryId) {
        queryClient.setQueryData<HotelStayHealthLog[]>(
          ['hotel-stay-health-logs', stay.id],
          (current) =>
            current?.map((entry) =>
              entry.id === editingStayNoteEntryId
                ? { ...entry, content: careDraft.content.trim() }
                : entry,
            ) ?? current,
        );
      }
      setCareDraft(EMPTY_HEALTH_DRAFT);
      setEditingStayNoteEntryId(null);
      setEditingCareEntrySource(null);
      setIsAddingCareLog(false);
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', stay?.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-health-logs', stay?.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline', stay?.id] });
      toast.success('Đã lưu ghi chú & sức khỏe');
    },
    onError: () => {
      toast.error('Không lưu được ghi chú & sức khỏe');
    },
  });

  const createCareLogMutation = useMutation({
    mutationFn: () =>
      hotelApi.createStayHealthLog(stay?.id as string, {
        content: careDraft.content.trim(),
      }),
    onSuccess: (_, __) => {
      setCareDraft(EMPTY_HEALTH_DRAFT);
      setEditingStayNoteEntryId(null);
      setEditingCareEntrySource(null);
      setIsAddingCareLog(false);
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', stay?.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-health-logs', stay?.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline', stay?.id] });
      toast.success('Đã lưu ghi chú & sức khỏe');
    },
    onError: () => {
      toast.error('Không lưu được ghi chú & sức khỏe');
    },
  });

  const deleteCareLogMutation = useMutation<unknown, unknown, CareLogEntry>({
    mutationFn: (entry: CareLogEntry) =>
      entry.source === 'health-log'
        ? hotelApi.deleteStayHealthLog(stay?.id as string, entry.id)
        : hotelApi.updateStay(stay?.id as string, {
            notes: '',
          }),
    onSuccess: (_, entry) => {
      setCareDraft(EMPTY_HEALTH_DRAFT);
      setEditingStayNoteEntryId(null);
      setEditingCareEntrySource(null);
      setIsAddingCareLog(false);
      if (stay?.id && entry.source === 'stay-note') {
        queryClient.setQueryData<HotelStay>(['hotel-stay', stay.id], (current) =>
          current ? { ...current, notes: '' } : current,
        );
      }
      if (stay?.id && entry.source === 'health-log') {
        queryClient.setQueryData<HotelStayHealthLog[]>(
          ['hotel-stay-health-logs', stay.id],
          (current) => current?.filter((item) => item.id !== entry.id) ?? current,
        );
      }
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay', stay?.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-health-logs', stay?.id] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline', stay?.id] });
      toast.success('Đã xóa ghi chú & sức khỏe');
    },
    onError: () => {
      toast.error('Không xóa được ghi chú & sức khỏe');
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: (nextStayId: string) =>
      hotelApi.checkoutStay(nextStayId, {
        checkOutActual: new Date().toISOString(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cages'] });
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline'] });
      onClose();
    },
  });

  const cancelStayMutation = useMutation({
    mutationFn: (notes: string) => {
      if (!stay?.id) return Promise.resolve(null);
      return hotelApi.updateStay(stay.id, {
        status: 'CANCELLED',
        notes: buildHotelStayCancelNotes(notes, stay.notes),
      });
    },
    onSuccess: (updatedStay) => {
      queryClient.invalidateQueries({ queryKey: ['cages'] });
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      if (updatedStay?.id) {
        queryClient.invalidateQueries({ queryKey: ['hotel-stay', updatedStay.id] });
        queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline', updatedStay.id] });
      }
      setShowCancelModal(false);
      toast.success('Đã hủy phiếu lưu trú');
    },
    onError: () => {
      toast.error('Không thể hủy phiếu lưu trú');
    },
  });

  const checkinMutation = useMutation({
    mutationFn: (nextStayId: string) =>
      hotelApi.updateStay(nextStayId, {
        status: 'CHECKED_IN',
        slotIndex: actionSlotIndex ?? stay?.slotIndex ?? currentStay?.slotIndex ?? undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cages'] });
      queryClient.invalidateQueries({ queryKey: ['stays'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay'] });
      queryClient.invalidateQueries({ queryKey: ['hotel-stay-timeline'] });
      onClose();
    },
  });

  return (
    <>
      <AppDialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        maxWidth="3xl"
        contentClassName="max-w-4xl"
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate">{petName}</span>
            <HotelStatusBadge status={stay?.status} />
            <CareModeBadge stay={stay} />
            <span className="border-border bg-background-tertiary text-foreground-muted rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
              {stay?.stayCode || (stay?.id ? `#${stay.id.slice(-6).toUpperCase()}` : '---')}
            </span>
          </span>
        }
        description={petDescription || `Mã thú cưng: ${petCode}`}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {stay && canShowCancel ? (
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  disabled={cancelStayMutation.isPending}
                  className={uiButtonDangerClass}
                >
                  {cancelStayMutation.isPending ? 'Đang hủy...' : 'Hủy phiếu'}
                </button>
              ) : null}
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {stay ? (
                <button
                  type="button"
                  title="In phiếu hotel"
                  onClick={() =>
                    printHotelStay(
                      {
                        stay,
                        shopName: printConfigQuery.data?.shopName,
                        shopAddress: printConfigQuery.data?.shopAddress,
                        shopPhone: printConfigQuery.data?.shopPhone,
                        branchName: stay.branch?.name,
                      },
                      printTemplateQuery.data ?? null,
                    )
                  }
                  className={uiButtonSecondaryClass}
                >
                  <Printer size={15} />
                  <span className="hidden sm:inline">In phiếu</span>
                </button>
              ) : null}
              <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
                Đóng
              </button>
              {canShowCheckIn && stay ? (
                <button
                  type="button"
                  onClick={() => checkinMutation.mutate(stay.id)}
                  disabled={!canCheckIn || checkinMutation.isPending}
                  className={uiButtonPrimaryClass}
                >
                  {checkinMutation.isPending ? 'Đang xử lý...' : 'Check-in ngay'}
                </button>
              ) : stay?.status === 'CHECKED_IN' ? (
                <button
                  type="button"
                  onClick={() => checkoutMutation.mutate(stay.id)}
                  disabled={!canCheckout || checkoutMutation.isPending}
                  className={uiButtonPrimaryClass}
                >
                  {checkoutMutation.isPending ? 'Đang xử lý...' : 'Checkout ngay'}
                </button>
              ) : null}
            </div>
          </div>
        }
      >
        {stay ? (
          <div className="border-border bg-background-base/50 -mx-5 -mt-4 mb-4 flex flex-wrap items-center justify-between gap-2 border-b px-5">
            <div role="tablist" aria-orientation="horizontal" className="flex items-center gap-1">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'info'}
                onClick={() => setActiveTab('info')}
                className={`relative inline-flex h-10 items-center px-3 text-[13px] transition-colors ${
                  activeTab === 'info'
                    ? 'text-primary-700 dark:text-primary-400 font-semibold'
                    : 'text-foreground-muted hover:text-foreground-base font-medium'
                }`}
              >
                Thông tin
                {activeTab === 'info' ? (
                  <span
                    aria-hidden="true"
                    className="bg-primary-500 absolute inset-x-2 bottom-0 h-[2px] rounded-t-sm"
                  />
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'history'}
                onClick={() => setActiveTab('history')}
                className={`relative inline-flex h-10 items-center px-3 text-[13px] transition-colors ${
                  activeTab === 'history'
                    ? 'text-primary-700 dark:text-primary-400 font-semibold'
                    : 'text-foreground-muted hover:text-foreground-base font-medium'
                }`}
              >
                Lịch sử
                {activeTab === 'history' ? (
                  <span
                    aria-hidden="true"
                    className="bg-primary-500 absolute inset-x-2 bottom-0 h-[2px] rounded-t-sm"
                  />
                ) : null}
              </button>
            </div>

            {canEditStayDates ? (
              <div className="flex items-center gap-1.5 py-1">
                {isEditingStayDates ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        setDateDraft(currentDateDraft);
                        setIsEditingStayDates(false);
                      }}
                      className={`${uiButtonSecondaryClass} h-8 px-2.5 text-xs`}
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => saveStayDatesMutation.mutate()}
                      disabled={!stayDatesChanged || saveStayDatesMutation.isPending}
                      className={`${uiButtonPrimaryClass} h-8 px-2.5 text-xs`}
                    >
                      <Save size={13} />
                      {saveStayDatesMutation.isPending ? 'Đang lưu...' : 'Lưu ngày'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      setDateDraft(currentDateDraft);
                      setIsEditingStayDates(true);
                    }}
                    className={`${uiButtonSecondaryClass} border-primary-500/30 bg-primary-500/8 text-primary-700 hover:bg-primary-500/15 dark:text-primary-300 h-8 px-2.5 text-xs`}
                  >
                    <Pencil size={12} />
                    Sửa ngày
                  </button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {!stay ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
            <p className="text-foreground-base text-sm font-medium">Không tìm thấy dữ liệu</p>
            <p className="text-foreground-muted mt-1 text-xs">Có thể đã xảy ra lỗi đồng bộ.</p>
          </div>
        ) : activeTab === 'history' ? (
          <HistorySection activities={activities} isLoading={timelineQuery.isFetching} />
        ) : (
          <div className="space-y-4">
            {detailQuery.isFetching ? (
              <div className="border-primary-500/20 bg-primary-500/5 text-primary-600 dark:text-primary-400 rounded-lg border px-3.5 py-2 text-xs">
                Đang đồng bộ dữ liệu chi tiết mới nhất...
              </div>
            ) : null}

            <FormGrid cols={3}>
              <InfoPanel className="group relative min-h-[116px] min-w-0 space-y-1.5">
                <InlineInfoLine
                  label="Khách hàng"
                  value={customer?.fullName || 'Khách lẻ (Khách vãng lai)'}
                  action={
                    customerId ? (
                      <Link
                        href={`/customers/${customerId}`}
                        className="text-primary-600 text-xs font-semibold hover:underline"
                      >
                        Chi tiết
                      </Link>
                    ) : null
                  }
                />
                <PhoneLine label="SĐT chính" phone={primaryPhone} />
                <div className="flex items-center justify-between gap-2">
                  {isEditingSecondaryPhone ? (
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      <span className="text-foreground-muted shrink-0 text-xs">SĐT phụ:</span>
                      <input
                        ref={secondaryPhoneInputRef}
                        type="tel"
                        value={secondaryPhoneDraft}
                        onChange={(e) => setSecondaryPhoneDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveSecondaryPhone();
                          if (e.key === 'Escape') setIsEditingSecondaryPhone(false);
                        }}
                        placeholder="Nhập SĐT phụ..."
                        maxLength={11}
                        className={`${uiInputClass} h-7 w-28 px-2 text-xs tabular-nums`}
                      />
                      <button
                        type="button"
                        onClick={handleSaveSecondaryPhone}
                        disabled={saveSecondaryPhoneMutation.isPending}
                        className={`${uiButtonPrimaryClass} h-7 px-2.5 text-xs`}
                      >
                        <Save size={11} />
                        Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingSecondaryPhone(false)}
                        className="border-input-border text-foreground-muted hover:bg-background-tertiary inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <PhoneLine label="SĐT phụ" phone={secondaryPhone} />
                      <button
                        type="button"
                        onClick={async () => {
                          setSecondaryPhoneDraft(secondaryPhone ?? '');
                          setIsEditingSecondaryPhone(true);
                        }}
                        title="Sửa SĐT phụ"
                        className="border-border text-foreground-muted hover:border-primary-500/40 hover:bg-primary-500/10 hover:text-primary-600 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors"
                      >
                        <Pencil size={11} />
                      </button>
                    </>
                  )}
                </div>
              </InfoPanel>

              <InfoPanel className="group relative min-h-[116px] min-w-0 space-y-1.5">
                <InlineInfoLine
                  label="Thú cưng"
                  value={petName}
                  action={
                    petId ? (
                      <Link
                        href={`/pets/${petId}`}
                        className="text-primary-600 text-xs font-semibold hover:underline"
                      >
                        Chi tiết
                      </Link>
                    ) : null
                  }
                />
                <InlineInfoLine
                  label="Mã"
                  value={<span className="font-mono tabular-nums">{petCode}</span>}
                />
                <InlineInfoLine
                  label="Hạng cân"
                  value={stay.weightBand?.label || weightLabel || 'Chưa xác định'}
                />
              </InfoPanel>

              <InfoPanel className="min-h-[116px] min-w-0 space-y-1.5">
                <InlineInfoLine
                  label="Đơn hàng"
                  value={
                    stay.order ? (
                      canReadOrders ? (
                        <Link
                          href={`/orders/${stay.order.id}`}
                          className="text-primary-600 font-mono font-semibold tabular-nums hover:underline"
                        >
                          {stay.order.orderNumber}
                        </Link>
                      ) : (
                        <span className="font-mono font-semibold tabular-nums">
                          {stay.order.orderNumber}
                        </span>
                      )
                    ) : (
                      'Chưa liên kết đơn POS'
                    )
                  }
                  action={<PaymentStatusBadge status={paymentStatus} />}
                />
                <InlineInfoLine
                  label="Đã thu"
                  value={
                    <span className="tabular-nums">{toMoney(stay.order?.paidAmount ?? 0)}</span>
                  }
                />
                <InlineInfoLine
                  label="Tổng đơn"
                  value={<span className="tabular-nums">{toMoney(stay.order?.total ?? 0)}</span>}
                />
              </InfoPanel>
            </FormGrid>

            <FormGrid cols={4}>
              {isEditingStayDates && canEditStayDates ? (
                stay.status === 'BOOKED' ? (
                  <label className="border-border bg-background-base min-w-0 rounded-xl border px-3 py-2.5">
                    <span className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                      Dự kiến nhận
                    </span>
                    <input
                      type="datetime-local"
                      value={dateDraft.scheduledCheckIn}
                      onChange={(event) =>
                        setDateDraft((draft) => ({
                          ...draft,
                          scheduledCheckIn: event.target.value,
                        }))
                      }
                      className={`${uiInputClass} mt-1 h-8 px-2 text-xs tabular-nums`}
                    />
                  </label>
                ) : (
                  <label className="border-border bg-background-base min-w-0 rounded-xl border px-3 py-2.5">
                    <span className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                      Check-in thực tế
                    </span>
                    <input
                      type="datetime-local"
                      value={dateDraft.checkedInAt}
                      onChange={(event) =>
                        setDateDraft((draft) => ({ ...draft, checkedInAt: event.target.value }))
                      }
                      className={`${uiInputClass} mt-1 h-8 px-2 text-xs tabular-nums`}
                    />
                  </label>
                )
              ) : (
                <div className="min-w-0 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                    <LogIn size={12} />
                    {stay.status === 'BOOKED' ? 'Dự kiến nhận' : 'Check-in'}
                  </div>
                  <div className="text-foreground-base mt-1 text-[13.5px] font-semibold tabular-nums">
                    {formatStayDate(stay.status === 'BOOKED' ? stay.checkIn : actualCheckIn) ||
                      '---'}
                  </div>
                </div>
              )}

              {isEditingStayDates && canEditStayDates ? (
                stay.status === 'CHECKED_OUT' ? (
                  <label className="border-border bg-background-base min-w-0 rounded-xl border px-3 py-2.5">
                    <span className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                      Check-out thực tế
                    </span>
                    <input
                      type="datetime-local"
                      value={dateDraft.checkOutActual}
                      onChange={(event) =>
                        setDateDraft((draft) => ({ ...draft, checkOutActual: event.target.value }))
                      }
                      className={`${uiInputClass} mt-1 h-8 px-2 text-xs tabular-nums`}
                    />
                  </label>
                ) : (
                  <label className="border-border bg-background-base min-w-0 rounded-xl border px-3 py-2.5">
                    <span className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                      Dự kiến trả
                    </span>
                    <input
                      type="datetime-local"
                      value={dateDraft.estimatedCheckOut}
                      onChange={(event) =>
                        setDateDraft((draft) => ({
                          ...draft,
                          estimatedCheckOut: event.target.value,
                        }))
                      }
                      className={`${uiInputClass} mt-1 h-8 px-2 text-xs tabular-nums`}
                    />
                  </label>
                )
              ) : (
                <div className="border-border bg-background-base min-w-0 rounded-xl border px-3 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                      Dự kiến trả
                    </div>
                    {canEditStayDates ? (
                      <button
                        type="button"
                        title="Sửa dự kiến trả"
                        onClick={async () => {
                          setDateDraft(currentDateDraft);
                          setIsEditingStayDates(true);
                        }}
                        className="text-foreground-muted hover:bg-primary-500/10 hover:text-primary-600 inline-flex h-5 w-5 items-center justify-center rounded transition-colors"
                      >
                        <Pencil size={11} />
                      </button>
                    ) : null}
                  </div>
                  <div className="text-foreground-base mt-1 text-[13.5px] font-semibold tabular-nums">
                    {formatStayDate(stay.estimatedCheckOut) || '---'}
                  </div>
                </div>
              )}

              <div className="min-w-0 rounded-xl border border-rose-500/30 bg-rose-500/5 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-600">
                  <LogOut size={12} />
                  Check-out
                </div>
                <div className="text-foreground-base mt-1 text-[13.5px] font-semibold tabular-nums">
                  {formatStayDate(actualCheckOut) || '---'}
                </div>
              </div>

              <InfoItem
                label="Số ngày"
                value={<span className="tabular-nums">{displayTotalDays || 0}</span>}
              />
            </FormGrid>

            {displayedPriceLines.length > 0 ? (
              <div className="border-border min-w-0 overflow-x-auto rounded-xl border">
                <div className="min-w-[520px]">
                  <div className="border-border bg-background-tertiary text-foreground-secondary grid grid-cols-[minmax(0,1fr)_52px_96px_84px_108px] gap-2 border-b px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider">
                    <div>Tên dịch vụ</div>
                    <div className="text-right">Ngày</div>
                    <div className="text-right">Đơn giá</div>
                    <div className="text-right">Chiết khấu</div>
                    <div className="text-right">Thành tiền</div>
                  </div>
                  <div className="divide-border/60 bg-background-base divide-y">
                    {displayedPriceLines.map((line, index) => (
                      <div
                        key={`${line.id ?? line.label}-${index}`}
                        className="grid grid-cols-[minmax(0,1fr)_52px_96px_84px_108px] items-center gap-2 px-3.5 py-2 text-[13px]"
                      >
                        <div className="text-foreground-base min-w-0 font-semibold leading-snug">
                          {line.label}
                        </div>
                        <div className="text-foreground-muted text-right tabular-nums">
                          {line.quantityDays}
                        </div>
                        <div className="text-foreground-base text-right font-medium tabular-nums">
                          {toMoney(line.unitPrice)}
                        </div>
                        <div className="text-foreground-base text-right font-medium tabular-nums">
                          {toMoney(line.discount)}
                        </div>
                        <div className="text-foreground-base text-right font-semibold tabular-nums">
                          {toMoney(line.subtotal)}
                        </div>
                      </div>
                    ))}
                    {extraServiceLines.map((line, index) => (
                      <div
                        key={`${line.id ?? line.label}-extra-${index}`}
                        className="bg-primary-500/4 grid grid-cols-[minmax(0,1fr)_52px_96px_84px_108px] items-center gap-2 px-3.5 py-2 text-[13px]"
                      >
                        <div className="text-foreground-base min-w-0 pl-3 font-medium leading-snug">
                          <span className="bg-primary-500/10 text-primary-600 mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                            Phụ
                          </span>
                          {line.label}
                        </div>
                        <div className="text-foreground-muted text-right tabular-nums">
                          {line.quantityDays}
                        </div>
                        <div className="text-foreground-base text-right font-medium tabular-nums">
                          {toMoney(line.unitPrice)}
                        </div>
                        <div className="text-foreground-base text-right font-medium tabular-nums">
                          {toMoney(line.discount)}
                        </div>
                        <div className="text-foreground-base text-right font-semibold tabular-nums">
                          {toMoney(line.subtotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="border-border text-foreground-muted rounded-xl border border-dashed px-4 py-4 text-center text-[13px]">
                Chưa có dòng tính giá chi tiết.
              </div>
            )}

            <section className="grid min-w-0 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
              <FormSection
                title="Đồ đi kèm"
                icon={<PawPrint size={14} />}
                actions={
                  canUpdateHotel ? (
                    isEditingAccessories ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            setNoteDraft((draft) => ({ ...draft, accessories: accessoryText }));
                            setIsEditingAccessories(false);
                          }}
                          className={`${uiButtonSecondaryClass} h-8 px-2.5 text-xs`}
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={() => saveAccessoriesMutation.mutate()}
                          disabled={
                            saveAccessoriesMutation.isPending ||
                            noteDraft.accessories === accessoryText
                          }
                          className={`${uiButtonPrimaryClass} h-8 px-2.5 text-xs`}
                        >
                          <Save size={13} />
                          {saveAccessoriesMutation.isPending ? 'Đang lưu...' : 'Lưu'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          setNoteDraft((draft) => ({ ...draft, accessories: accessoryText }));
                          setIsEditingAccessories(true);
                        }}
                        className={`${uiButtonSecondaryClass} border-primary-500/30 bg-primary-500/8 text-primary-700 hover:bg-primary-500/15 dark:text-primary-300 h-8 px-2.5 text-xs`}
                      >
                        Sửa
                      </button>
                    )
                  ) : null
                }
              >
                {isEditingAccessories ? (
                  <textarea
                    value={noteDraft.accessories}
                    onChange={(event) => {
                      setNoteDraft((draft) => ({ ...draft, accessories: event.target.value }));
                      autoResizeTextArea(event.currentTarget);
                    }}
                    rows={2}
                    disabled={!canUpdateHotel}
                    className={`${uiTextareaClass} min-h-10 resize-none overflow-hidden`}
                    placeholder="Nhập đồ đi kèm..."
                  />
                ) : (
                  <div className="border-border/60 bg-background-base text-foreground-base min-h-10 whitespace-pre-wrap rounded-lg border px-3 py-2 text-[13px] leading-5">
                    {accessoryText || 'Chưa có đồ đi kèm.'}
                  </div>
                )}
              </FormSection>

              <FormSection
                title="Ghi chú & Sức khỏe"
                icon={<HeartPulse size={14} />}
                actions={
                  canUpdateHotel ? (
                    isAddingCareLog ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            setCareDraft(EMPTY_HEALTH_DRAFT);
                            setEditingStayNoteEntryId(null);
                            setEditingCareEntrySource(null);
                            setIsAddingCareLog(false);
                          }}
                          className={`${uiButtonSecondaryClass} h-8 px-2.5 text-xs`}
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingStayNoteEntryId) {
                              saveCareLogMutation.mutate();
                            } else {
                              createCareLogMutation.mutate();
                            }
                          }}
                          disabled={
                            !careDraft.content.trim() ||
                            createCareLogMutation.isPending ||
                            saveCareLogMutation.isPending
                          }
                          className={`${uiButtonPrimaryClass} h-8 px-2.5 text-xs`}
                        >
                          <Save size={13} />
                          {createCareLogMutation.isPending || saveCareLogMutation.isPending
                            ? 'Đang lưu...'
                            : 'Lưu'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          setCareDraft(EMPTY_HEALTH_DRAFT);
                          setEditingStayNoteEntryId(null);
                          setEditingCareEntrySource(null);
                          setIsAddingCareLog(true);
                        }}
                        className={`${uiButtonSecondaryClass} border-primary-500/30 bg-primary-500/8 text-primary-700 hover:bg-primary-500/15 dark:text-primary-300 h-8 px-2.5 text-xs`}
                      >
                        Thêm
                      </button>
                    )
                  ) : null
                }
              >
                {isAddingCareLog ? (
                  <div className="mb-3">
                    <textarea
                      value={careDraft.content}
                      onChange={(event) => {
                        setCareDraft({ content: event.target.value });
                        autoResizeTextArea(event.currentTarget);
                      }}
                      disabled={!canUpdateHotel}
                      rows={2}
                      className={`${uiTextareaClass} min-h-10 resize-none overflow-hidden`}
                      placeholder="Nhập ghi chú hoặc tình trạng sức khỏe..."
                    />
                  </div>
                ) : null}

                <CareLogList
                  entries={careEntries}
                  isLoading={healthLogsQuery.isFetching}
                  canUpdate={canUpdateHotel}
                  onEditStayNote={(entry) => {
                    setCareDraft({ content: entry.content });
                    setEditingStayNoteEntryId(entry.id);
                    setEditingCareEntrySource(entry.source);
                    setIsAddingCareLog(true);
                  }}
                  onDeleteStayNote={setCareLogDeleteTarget}
                />
              </FormSection>
            </section>
          </div>
        )}
      </AppDialog>

      <CancelStayNotesModal
        isOpen={showCancelModal}
        stay={stay}
        isPending={cancelStayMutation.isPending}
        onClose={() => setShowCancelModal(false)}
        onConfirm={(notes) => cancelStayMutation.mutate(notes)}
      />

      <AppDialog
        open={Boolean(careLogDeleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteCareLogMutation.isPending) {
            setCareLogDeleteTarget(null);
          }
        }}
        title="Bạn có chắc muốn xóa ghi chú này?"
        description="Thao tác này không thể hoàn tác."
        icon={
          <div className="border-warning/25 bg-warning/10 text-warning flex h-10 w-10 items-center justify-center rounded-xl border">
            <AlertTriangle size={18} />
          </div>
        }
        maxWidth="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCareLogDeleteTarget(null)}
              disabled={deleteCareLogMutation.isPending}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => {
                if (careLogDeleteTarget) {
                  deleteCareLogMutation.mutate(careLogDeleteTarget);
                }
                setCareLogDeleteTarget(null);
              }}
              disabled={deleteCareLogMutation.isPending}
              className={uiButtonDangerClass}
            >
              Xác nhận
            </button>
          </>
        }
      >
        {careLogDeleteTarget?.content ? (
          <p className="border-border bg-background-base text-foreground-secondary rounded-lg border px-3 py-2 text-[13px]">
            {careLogDeleteTarget.content}
          </p>
        ) : null}
      </AppDialog>
    </>
  );
}
