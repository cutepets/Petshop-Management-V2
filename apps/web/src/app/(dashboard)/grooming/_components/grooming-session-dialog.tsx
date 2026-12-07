'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  LogOut,
  Phone,
  PawPrint,
  Printer,
  RefreshCw,
  Save,
  Scissors,
  Tag,
  Trash2,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';

import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import {
  groomingApi,
  type GroomingOrderItem,
  type GroomingSession,
  type GroomingSessionPricingSnapshot,
  type SpaExtraServiceLine,
} from '@/lib/api/grooming.api';
import { petApi } from '@/lib/api/pet.api';
import { staffApi } from '@/lib/api/staff.api';
import { pricingApi, type SpaPriceRule } from '@/lib/api/pricing.api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useAuthStore } from '@/stores/auth.store';
import {
  formatGroomingDateTime,
  GroomingStatusBadge,
  toDateTimeLocalValue,
} from './grooming-status';
import { formatDateTime } from '@/lib/utils';
import { CancelNotesModal } from './cancel-notes-modal';
import { canCancelGroomingSessionInDialog } from './grooming-session-dialog.utils';
import { settingsApi } from '@/lib/api/settings.api';
import { printGroomingSession } from '@/lib/grooming-print';
import { confirmDialog } from '@/components/ui/confirmation-provider';

const GROOMING_STATUS_VI: Record<string, string> = {
  BOOKED: 'Đặt lịch',
  PENDING: 'Chờ làm',
  IN_PROGRESS: 'Đang làm',
  COMPLETED: 'Hoàn thành',
  RETURNED: 'Đã trả',
  CANCELLED: 'Đã hủy',
};

function translateStatus(status?: string | null) {
  if (!status) return null;
  return GROOMING_STATUS_VI[status] ?? status;
}

function buildHistorySummary(entry: any) {
  const actorName =
    entry.performedByUser?.fullName ?? entry.performedByUser?.username ?? 'Chưa xác định';
  const statusLabel =
    entry.fromStatus || entry.toStatus
      ? [
          entry.fromStatus ? translateStatus(entry.fromStatus) : null,
          entry.toStatus ? `→ ${translateStatus(entry.toStatus)}` : null,
        ]
          .filter(Boolean)
          .join(' ')
      : null;

  return [actorName, statusLabel, entry.note].filter(Boolean).join(' • ');
}

function HistorySection({ timeline }: { timeline: any[] }) {
  return (
    <div className="py-2">
      <div className="border-border/60 bg-background-secondary/30 rounded-2xl border p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="text-foreground-muted text-xs font-semibold uppercase tracking-[0.18em]">
            Lịch sử thao tác
          </div>
        </div>

        {timeline && timeline.length > 0 ? (
          <div className="mt-4 space-y-4">
            {timeline.map((entry: any, index: number) => (
              <div key={entry.id} className="grid grid-cols-[16px_1fr] gap-4">
                <div className="flex flex-col items-center">
                  <span className="bg-primary-500 ring-primary-500/10 mt-1.5 h-2 w-2 rounded-full ring-4" />
                  {index < timeline.length - 1 ? (
                    <span className="bg-border/60 mt-2 h-full w-px" />
                  ) : null}
                </div>
                <div className="border-border/40 bg-background-base hover:bg-primary-500/4 rounded-xl border px-3.5 py-3 transition-colors duration-150">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-primary-400 truncate text-sm font-semibold">
                      {entry.action}
                    </div>
                    <div className="text-foreground-muted shrink-0 whitespace-nowrap text-[11px]">
                      {formatDateTime(entry.createdAt)}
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
          <div className="border-border text-foreground-muted mt-4 rounded-xl border border-dashed px-4 py-5 text-center text-sm">
            Chưa có lịch sử thao tác cho dịch vụ này.
          </div>
        )}
      </div>
    </div>
  );
}

function getOrderItemServiceRole(item: { pricingSnapshot?: Record<string, unknown> | null }) {
  const snapshot = (item.pricingSnapshot ?? {}) as Record<string, any>;
  return snapshot.serviceRole === 'EXTRA' || snapshot.pricingSnapshot?.serviceRole === 'EXTRA'
    ? 'EXTRA'
    : 'MAIN';
}

function getSessionExtraServices(session?: GroomingSession | null): SpaExtraServiceLine[] {
  const snapshot = (session?.pricingSnapshot ?? {}) as Record<string, any>;
  return session?.extraServices ?? snapshot.extraServices ?? [];
}

function getLinkedSessionSnapshot(session?: GroomingSession | null) {
  return ((session?.pricingSnapshot ?? {}) as GroomingSessionPricingSnapshot) ?? {};
}

type SpaServiceLineRole = 'MAIN' | 'EXTRA';
type SpaServiceLineSource = 'order' | 'snapshot' | 'draft';

interface SpaServiceLine {
  discountItem?: number;
  key: string;
  role: SpaServiceLineRole;
  source: SpaServiceLineSource;
  name: string;
  quantity: number;
  unitPrice: number;
  lineDiscount: number;
  lineTotal: number;
  pricingRuleId?: string;
}

const moneyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});
const numberFormatter = new Intl.NumberFormat('vi-VN');

function toSafeNumber(value: unknown, fallback = 0) {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function formatMoney(value: number) {
  return moneyFormatter.format(toSafeNumber(value));
}

function formatNumber(value: number) {
  return numberFormatter.format(toSafeNumber(value));
}

function buildSpaOrderLine(item: GroomingOrderItem, index: number): SpaServiceLine {
  const quantity = Math.max(1, toSafeNumber(item.quantity, 1));
  const unitPrice = toSafeNumber(item.unitPrice);
  const lineDiscount = toSafeNumber(item.discountItem);
  return {
    key: item.id ?? `order-${index}`,
    role: getOrderItemServiceRole(item),
    source: 'order',
    name: item.description?.trim() || 'Dịch vụ',
    quantity,
    unitPrice,
    lineDiscount,
    lineTotal: unitPrice * quantity - lineDiscount,
  };
}

function buildSpaExtraLine(
  service: SpaExtraServiceLine,
  index: number,
  source: SpaServiceLineSource,
): SpaServiceLine {
  const quantity = Math.max(1, toSafeNumber(service.quantity, 1));
  const unitPrice = toSafeNumber(service.price);
  const lineDiscount = toSafeNumber(service.discountItem);
  return {
    key: service.orderItemId ?? service.pricingRuleId ?? `${source}-extra-${index}-${service.name}`,
    role: 'EXTRA',
    source,
    name: service.name?.trim() || 'Dịch vụ phụ',
    quantity,
    unitPrice,
    lineDiscount,
    lineTotal: toSafeNumber(service.total, unitPrice * quantity - lineDiscount),
    pricingRuleId: service.pricingRuleId,
  };
}

function buildSpaMainSnapshotLine(
  snapshot: GroomingSessionPricingSnapshot,
  fallbackName?: string,
  fallbackPrice?: number,
): SpaServiceLine | null {
  const mainService = snapshot.mainService ?? null;
  const quantity = Math.max(1, toSafeNumber(mainService?.quantity, 1));
  const unitPrice = toSafeNumber(
    mainService?.price,
    toSafeNumber(snapshot.mainPrice, toSafeNumber(fallbackPrice)),
  );
  const lineDiscount = toSafeNumber(mainService?.discountItem);
  const name =
    mainService?.name?.trim() ||
    mainService?.packageCode?.trim() ||
    snapshot.packageCode?.trim() ||
    fallbackName?.trim() ||
    (unitPrice > 0 ? 'Dịch vụ chính' : '');

  if (!name) return null;

  return {
    key: `main-${snapshot.packageCode ?? fallbackName ?? 'service'}`,
    role: 'MAIN',
    source: 'snapshot',
    name,
    quantity,
    unitPrice,
    lineDiscount,
    lineTotal: toSafeNumber(mainService?.total, unitPrice * quantity - lineDiscount),
  };
}

function buildSpaDraftMainLine(packageName: string, price?: number): SpaServiceLine | null {
  const unitPrice = toSafeNumber(price);
  const trimmedName = packageName.trim();
  const name = trimmedName || (unitPrice > 0 ? 'Dịch vụ chính' : '');
  if (!name) return null;

  return {
    key: `draft-main-${trimmedName || unitPrice}`,
    role: 'MAIN',
    source: 'draft',
    name,
    quantity: 1,
    unitPrice,
    lineDiscount: 0,
    lineTotal: unitPrice,
  };
}

function SpaServiceLineRow({
  line,
  index,
  disabled = false,
  onQuantityChange,
  onRemove,
}: {
  line: SpaServiceLine;
  index: number;
  disabled?: boolean;
  onQuantityChange?: (quantity: number) => void;
  onRemove?: () => void;
}) {
  const isEditable = Boolean(onQuantityChange || onRemove);

  if (isEditable) {
    return (
      <div className="border-border/60 bg-background-base/60 grid grid-cols-[minmax(0,1fr)_88px_112px_32px] items-center gap-2 rounded-xl border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="bg-primary-500/15 text-primary-500 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold">
            {index}
          </span>
          <div className="min-w-0">
            <p className="text-foreground truncate text-sm font-medium">{line.name}</p>
            <p className="text-foreground-muted text-[11px]">
              {formatNumber(line.unitPrice)} / lần
              {line.lineDiscount > 0 ? ` • CK ${formatNumber(line.lineDiscount)}` : ''}
            </p>
          </div>
        </div>
        <input
          type="number"
          min={1}
          value={line.quantity}
          disabled={disabled || !onQuantityChange}
          onChange={(event) => onQuantityChange?.(Number(event.target.value))}
          className={`${uiInputClass} h-8 px-2 text-center text-xs tabular-nums`}
        />
        <div className="text-foreground text-right text-xs font-semibold tabular-nums">
          {formatMoney(line.lineTotal)}
        </div>
        <button
          type="button"
          disabled={disabled || !onRemove}
          onClick={onRemove}
          className="text-error hover:bg-error/10 inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50"
        >
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="border-border/60 bg-background-base/60 grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-3 gap-y-0.5 rounded-xl border px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="bg-primary-500/15 text-primary-500 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold">
          {index}
        </span>
        <span className="text-foreground truncate text-sm font-medium">{line.name}</span>
      </div>
      <span className="text-foreground-muted whitespace-nowrap text-[11px]">
        {formatNumber(line.unitPrice)} × {line.quantity}
      </span>
      {line.lineDiscount > 0 ? (
        <span className="whitespace-nowrap text-[11px] text-rose-500">
          -{formatNumber(line.lineDiscount)}
        </span>
      ) : (
        <span className="text-foreground-muted/40 text-[11px]">—</span>
      )}
      <span className="text-foreground shrink-0 text-xs font-semibold">
        {formatMoney(line.lineTotal)}
      </span>
    </div>
  );
}

function isCommonSpaExtraRule(rule: SpaPriceRule, petWeight?: number | null) {
  if (rule.species || rule.weightBandId || rule.weightBand) return false;
  const hasMin = rule.minWeight !== null && rule.minWeight !== undefined;
  const hasMax = rule.maxWeight !== null && rule.maxWeight !== undefined;
  if (!hasMin && !hasMax) return true;
  if (!Number.isFinite(Number(petWeight))) return false;
  const weight = Number(petWeight);
  const minWeight = Number(rule.minWeight ?? 0);
  const maxWeight =
    rule.maxWeight === null || rule.maxWeight === undefined
      ? Number.POSITIVE_INFINITY
      : Number(rule.maxWeight);
  return weight >= minWeight && weight < maxWeight;
}

const groomingSchema = z.object({
  petId: z.string().min(1, 'Vui lòng chọn thú cưng'),
  branchId: z.string().optional(),
  staffId: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  notes: z.string().optional(),
  packageCode: z.string().optional(),
  price: z.number().nonnegative('Giá không hợp lệ').optional(),
  surcharge: z.number().nonnegative('Phụ phí không hợp lệ').optional(),
  status: z
    .enum(['BOOKED', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'RETURNED', 'CANCELLED'] as const)
    .optional(),
});

type FormData = z.infer<typeof groomingSchema>;

interface GroomingSessionDialogProps {
  isOpen: boolean;
  mode: 'create' | 'detail';
  session: GroomingSession | null;
  onClose: () => void;
}

export function GroomingSessionDialog({
  isOpen,
  mode,
  session,
  onClose,
}: GroomingSessionDialogProps) {
  const isEditing = mode === 'detail' && Boolean(session);
  const queryClient = useQueryClient();
  const { hasPermission, hasAnyPermission, permissions } = useAuthorization();
  const activeBranchId = useAuthStore((s) => s.activeBranchId);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'info' | 'history'>('info');
  const [searchStaff, setSearchStaff] = useState('');
  const [showStaffDropdown, setShowStaffDropdown] = useState(false);
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  const [selectedExtraServices, setSelectedExtraServices] = useState<SpaExtraServiceLine[]>([]);

  const petsQuery = useQuery({
    queryKey: ['pets', 'grooming-modal'],
    queryFn: () => petApi.getPets({ limit: 500 }),
    enabled: isOpen && mode === 'create',
  });

  const staffQuery = useQuery({
    queryKey: ['staff', 'grooming-modal'],
    queryFn: staffApi.getAll,
    enabled: isOpen,
  });

  const printTemplateQuery = useQuery({
    queryKey: ['settings.print-templates', 'spa_receipt_k80'],
    queryFn: () => settingsApi.getPrintTemplateByType('spa_receipt_k80'),
    enabled: isOpen && isEditing,
    retry: false,
  });

  const printConfigQuery = useQuery({
    queryKey: ['settings', 'configs', 'print-shop'],
    queryFn: () => settingsApi.getConfigs(['shopName', 'shopAddress', 'shopPhone']),
    enabled: isOpen && isEditing,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const sessionId = isEditing ? session?.id : undefined;
  const sessionDetailQuery = useQuery({
    queryKey: ['grooming-session', sessionId],
    queryFn: () => groomingApi.getSession(sessionId!),
    enabled: isOpen && isEditing && Boolean(sessionId),
  });
  const activeSession = sessionDetailQuery.data ?? session;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(groomingSchema),
    defaultValues: {
      petId: '',
      branchId: activeBranchId ?? '',
      staffId: '',
      startTime: toDateTimeLocalValue(new Date().toISOString()),
      endTime: '',
      notes: '',
      price: undefined,
      surcharge: undefined,
      packageCode: '',
      status: 'PENDING',
    },
  });

  const watchPetId = watch('petId');
  const watchPackageCode = watch('packageCode');
  const watchStatus = watch('status');
  const watchPrice = watch('price');
  const watchSurcharge = watch('surcharge');

  const linkedOrderItems = activeSession?.orderItems ?? [];
  const linkedSessionSnapshot = getLinkedSessionSnapshot(activeSession);
  const snapshotExtraServices = getSessionExtraServices(activeSession);
  const isLinkedToOrder =
    isEditing &&
    Boolean(activeSession?.orderId || activeSession?.order || linkedOrderItems.length > 0);
  const linkedOrderLines = linkedOrderItems.map((item, index) => buildSpaOrderLine(item, index));
  const linkedMainOrderItems = linkedOrderLines.filter((item) => item.role === 'MAIN');
  const linkedExtraOrderItems = linkedOrderLines.filter((item) => item.role === 'EXTRA');
  const linkedMainBaseAmount =
    linkedMainOrderItems.length > 0
      ? linkedMainOrderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
      : Number(linkedSessionSnapshot.mainService?.price ?? linkedSessionSnapshot.mainPrice ?? 0) *
        Number(linkedSessionSnapshot.mainService?.quantity ?? 1);
  const linkedExtraBaseAmount =
    linkedExtraOrderItems.length > 0
      ? linkedExtraOrderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
      : Number(linkedSessionSnapshot.extraTotal ?? 0);
  const linkedOrderBaseAmount = linkedMainBaseAmount + linkedExtraBaseAmount;
  const linkedOrderDiscount =
    linkedOrderItems.length > 0
      ? linkedOrderItems.reduce((sum, item) => sum + (item.discountItem ?? 0), 0)
      : Number(
          linkedSessionSnapshot.discountAmount ??
            linkedSessionSnapshot.mainService?.discountItem ??
            0,
        );
  const linkedOrderTotal = Math.max(
    0,
    linkedOrderItems.length > 0
      ? linkedOrderBaseAmount - linkedOrderDiscount
      : Number(
          linkedSessionSnapshot.totalPrice ??
            linkedSessionSnapshot.totalAmount ??
            linkedOrderBaseAmount - linkedOrderDiscount,
        ),
  );

  // Derive species from selected pet (create mode) or existing session (detail mode)
  const selectedPetSpecies =
    mode === 'create'
      ? (petsQuery.data?.data?.find((p: any) => p.id === watchPetId)?.species ?? undefined)
      : (activeSession?.pet?.species ?? undefined);

  const packagesQuery = useQuery({
    queryKey: ['grooming-packages', selectedPetSpecies ?? 'all'],
    queryFn: () => groomingApi.getPackages(selectedPetSpecies),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  const availablePackages = packagesQuery.data ?? [];
  const selectedPetWeight =
    mode === 'create'
      ? (petsQuery.data?.data?.find((p: any) => p.id === watchPetId)?.weight ?? null)
      : (activeSession?.weightAtBooking ?? null);
  const spaExtraRulesQuery = useQuery({
    queryKey: ['grooming-extra-services', 'common'],
    queryFn: () => pricingApi.getSpaRules({ isActive: true }),
    enabled: isOpen && !isLinkedToOrder,
    staleTime: 30_000,
  });
  const availableExtraRules = (spaExtraRulesQuery.data ?? []).filter((rule) =>
    isCommonSpaExtraRule(rule, selectedPetWeight),
  );
  const selectedPackageLabel =
    availablePackages.find((pkg: { code: string; label: string }) => pkg.code === watchPackageCode)
      ?.label ??
    watchPackageCode ??
    '';
  const standaloneMainLine = buildSpaDraftMainLine(selectedPackageLabel, watchPrice);
  const standaloneExtraLines = selectedExtraServices.map((service, index) =>
    buildSpaExtraLine(service, index, 'draft'),
  );
  const snapshotMainLine = buildSpaMainSnapshotLine(
    linkedSessionSnapshot,
    activeSession?.packageCode ?? undefined,
    activeSession?.price ?? undefined,
  );
  const snapshotExtraLines = snapshotExtraServices.map((service, index) =>
    buildSpaExtraLine(service, index, 'snapshot'),
  );
  const rawSpaServiceLines = isLinkedToOrder
    ? linkedOrderLines.length > 0
      ? linkedOrderLines
      : [...(snapshotMainLine ? [snapshotMainLine] : []), ...snapshotExtraLines]
    : [...(standaloneMainLine ? [standaloneMainLine] : []), ...standaloneExtraLines];
  const spaServiceLines = [
    ...rawSpaServiceLines.filter((line) => line.role === 'MAIN'),
    ...rawSpaServiceLines.filter((line) => line.role === 'EXTRA'),
  ];
  const mainServiceLines = spaServiceLines.filter((line) => line.role === 'MAIN');
  const extraServiceLines = spaServiceLines.filter((line) => line.role === 'EXTRA');
  const hasMultipleMainServices = mainServiceLines.length > 1;
  const serviceSubtotal = spaServiceLines.reduce(
    (sum, line) => sum + line.unitPrice * line.quantity,
    0,
  );
  const serviceLineDiscount = spaServiceLines.reduce((sum, line) => sum + line.lineDiscount, 0);
  const standaloneAdjustment = toSafeNumber(watchSurcharge);
  const serviceSummaryDiscount = isLinkedToOrder ? linkedOrderDiscount : serviceLineDiscount;
  const serviceSummaryTotal = isLinkedToOrder
    ? linkedOrderTotal
    : Math.max(0, serviceSubtotal - serviceLineDiscount + standaloneAdjustment);
  const standaloneTotal = serviceSummaryTotal;
  const displayedPrice = isLinkedToOrder ? linkedMainBaseAmount : watchPrice;
  const displayedAdjustment = isLinkedToOrder ? linkedOrderDiscount : watchSurcharge;

  useEffect(() => {
    if (isOpen) {
      setActiveTab('info');
      if (mode === 'detail' && activeSession) {
        const activeSnapshot = getLinkedSessionSnapshot(activeSession);
        const activeExtraServices = getSessionExtraServices(activeSession);
        reset({
          petId: activeSession.petId,
          branchId: activeSession.branchId ?? activeBranchId ?? '',
          staffId: activeSession.staffId ?? '',
          startTime: toDateTimeLocalValue(activeSession.startTime),
          endTime: toDateTimeLocalValue(activeSession.endTime),
          notes: activeSession.notes ?? '',
          price: isLinkedToOrder
            ? linkedMainBaseAmount
            : (activeSnapshot.mainPrice ?? activeSession.price ?? undefined),
          surcharge: isLinkedToOrder ? linkedOrderDiscount : (activeSession.surcharge ?? undefined),
          packageCode: activeSession.packageCode ?? '',
          status: activeSession.status,
        });
        const prevStaffIds =
          activeSession.assignedStaff?.map((s) => s.id) ??
          (activeSession.staffId ? [activeSession.staffId] : []);
        setSelectedStaffIds(prevStaffIds);
        setSelectedExtraServices(isLinkedToOrder ? [] : activeExtraServices);
      } else if (mode === 'create') {
        reset({
          petId: '',
          branchId: activeBranchId ?? '',
          staffId: '',
          startTime: toDateTimeLocalValue(new Date().toISOString()),
          endTime: '',
          notes: '',
          price: undefined,
          surcharge: undefined,
          packageCode: '',
          status: 'PENDING',
        });
        setSelectedStaffIds([]);
        setSelectedExtraServices([]);
      }
    }
  }, [
    isOpen,
    mode,
    activeSession,
    reset,
    activeBranchId,
    isLinkedToOrder,
    linkedMainBaseAmount,
    linkedOrderDiscount,
  ]);

  const calculateMutation = useMutation({
    mutationFn: async () => {
      if (!watchPetId || !watchPackageCode) return null;
      return groomingApi.calculatePrice({
        petId: watchPetId,
        packageCode: watchPackageCode,
      });
    },
    onSuccess: (data) => {
      if (data?.price !== undefined) {
        setValue('price', data.price, { shouldValidate: true });
        toast.success('Đã tính giá tự động thành công (tuyến ' + data.weightBand.label + ')');
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Không thể tính giá tự động');
    },
  });

  const { mutate: triggerCalculate } = calculateMutation;
  useEffect(() => {
    if (mode === 'create' && watchPetId && watchPackageCode) {
      triggerCalculate();
    }
  }, [watchPetId, watchPackageCode, mode, triggerCalculate]);

  const saveMutation = useMutation({
    mutationFn: async (data: FormData) => {
      const payload: any = {
        petId: data.petId,
        branchId: data.branchId || undefined,
        staffId: selectedStaffIds.length > 0 ? selectedStaffIds[0] : undefined,
        staffIds: selectedStaffIds,
        startTime: data.startTime || undefined,
        endTime: data.endTime || undefined,
        notes: data.notes?.trim() || undefined,
        packageCode: data.packageCode || undefined,
      };

      if (!isLinkedToOrder) {
        payload.price =
          typeof data.price === 'number' && !Number.isNaN(data.price) ? data.price : undefined;
        payload.surcharge =
          typeof data.surcharge === 'number' && !Number.isNaN(data.surcharge) ? data.surcharge : 0;
        payload.extraServices = selectedExtraServices;
      }

      if (mode === 'create' || !session) {
        return groomingApi.createSession(payload);
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { petId: _petId, ...updatePayload } = payload;
      return groomingApi.updateSession({
        id: session.id,
        ...updatePayload,
        status: data.status,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      if (session?.id) {
        queryClient.invalidateQueries({ queryKey: ['grooming-session', session.id] });
      }
      if (isLinkedToOrder) {
        queryClient.invalidateQueries({ queryKey: ['order'] });
        queryClient.invalidateQueries({ queryKey: ['order-timeline'] });
      }
      toast.success(isEditing ? 'Đã cập nhật phiên grooming' : 'Đã tạo phiên grooming');
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể lưu phiên grooming');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!session) return null;
      return groomingApi.deleteSession(session.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      if (session?.id) {
        queryClient.invalidateQueries({ queryKey: ['grooming-session', session.id] });
      }
      queryClient.invalidateQueries({ queryKey: ['order'] });
      queryClient.invalidateQueries({ queryKey: ['order-timeline'] });
      toast.success('Đã xóa phiên grooming');
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xóa phiên grooming');
    },
  });

  const contactStatusMutation = useMutation({
    mutationFn: async (contactStatus: 'CALLED' | 'UNCALLED') => {
      if (!session) return null;
      return groomingApi.updateSession({ id: session.id, contactStatus });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      if (session?.id) {
        queryClient.invalidateQueries({ queryKey: ['grooming-session', session.id] });
      }
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật liên hệ');
    },
  });

  const returnMutation = useMutation({
    mutationFn: async () => {
      if (!session) return null;
      return groomingApi.updateSession({ id: session.id, status: 'RETURNED' });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      if (session?.id) {
        queryClient.invalidateQueries({ queryKey: ['grooming-session', session.id] });
      }
      toast.success('Đã trả thú cưng cho khách');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật trạng thái');
    },
  });

  const cancelSessionMutation = useMutation({
    mutationFn: async (notes: string) => {
      if (!session) return null;
      const existingNotes = (activeSession?.notes ?? watch('notes') ?? '').trim();
      const cancelNote = notes.trim();
      const combinedNotes = cancelNote
        ? [`Lý do hủy: ${cancelNote}`, existingNotes].filter(Boolean).join('\n\n')
        : existingNotes;

      return groomingApi.updateSession({
        id: session.id,
        status: 'CANCELLED',
        ...(combinedNotes ? { notes: combinedNotes } : {}),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      if (session?.id) {
        queryClient.invalidateQueries({ queryKey: ['grooming-session', session.id] });
      }
      if (isLinkedToOrder) {
        queryClient.invalidateQueries({ queryKey: ['order'] });
        queryClient.invalidateQueries({ queryKey: ['order-timeline'] });
      }
      toast.success('Đã hủy phiếu grooming');
      setShowCancelModal(false);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể hủy phiếu grooming');
    },
  });

  const revertCancelMutation = useMutation({
    mutationFn: async () => {
      if (!session) return null;
      return groomingApi.updateSession({ id: session.id, status: 'PENDING' });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      if (session?.id)
        queryClient.invalidateQueries({ queryKey: ['grooming-session', session.id] });
      toast.success('Đã hoàn hủy phiếu — chuyển về Chờ làm');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể hoàn hủy');
    },
  });

  if (!isOpen) return null;

  const pets = petsQuery.data?.data ?? [];
  const staffOptions = (staffQuery.data ?? []).filter(
    (staff) => !['RESIGNED', 'QUIT'].includes(staff.status),
  );

  const canUpdateSession =
    mode === 'create' ||
    hasAnyPermission(['grooming.update', 'grooming.start', 'grooming.complete', 'grooming.cancel']);
  const canCancelSession = canCancelGroomingSessionInDialog({
    isEditing,
    status: activeSession?.status,
    permissions,
  });
  const canDeleteSession = isEditing && hasPermission('grooming.cancel') && !isLinkedToOrder;
  const canReadOrders = hasAnyPermission(['order.read.all', 'order.read.assigned']);

  const getPetInfo = () => {
    if (mode === 'detail' && activeSession) {
      return {
        petId: activeSession.petId,
        customerId: activeSession.pet?.customer?.id || activeSession.customerId,
        name: activeSession.petName,
        label: activeSession.pet?.breed || activeSession.pet?.species || 'Không rõ giống',
        code: activeSession.pet?.petCode || activeSession.petId,
        customerName: activeSession.pet?.customer?.fullName || 'Khách lẻ',
        customerPhone: activeSession.pet?.customer?.phone || '—',
      };
    }
    const pet = pets.find((p) => p.id === watchPetId);
    if (pet) {
      return {
        petId: pet.id,
        customerId: pet.customer?.id || pet.customerId,
        name: pet.name,
        label: pet.breed || pet.species || 'Không rõ giống',
        code: pet.petCode || pet.id,
        customerName: pet.customer?.fullName || 'Khách lẻ',
        customerPhone: pet.customer?.phone || '—',
      };
    }
    return {
      petId: '',
      customerId: '',
      name: 'Chọn thú cưng',
      label: '',
      code: '',
      customerName: '',
      customerPhone: '',
    };
  };

  const petInfo = getPetInfo();
  const addExtraService = (rule: SpaPriceRule) => {
    if (selectedExtraServices.some((service) => service.pricingRuleId === rule.id)) return;
    setSelectedExtraServices((current) => [
      ...current,
      {
        pricingRuleId: rule.id,
        sku: rule.sku ?? null,
        name: rule.packageCode,
        price: rule.price,
        quantity: 1,
        durationMinutes: rule.durationMinutes ?? null,
      },
    ]);
  };
  const updateExtraQuantity = (pricingRuleId: string | undefined, quantity: number) => {
    setSelectedExtraServices((current) =>
      current.map((service) =>
        service.pricingRuleId === pricingRuleId
          ? { ...service, quantity: Math.max(1, Number(quantity) || 1) }
          : service,
      ),
    );
  };
  const removeExtraService = (pricingRuleId: string | undefined) => {
    setSelectedExtraServices((current) =>
      current.filter((service) => service.pricingRuleId !== pricingRuleId),
    );
  };
  const sessionLabel =
    isEditing && activeSession
      ? activeSession.sessionCode || activeSession.id.slice(-8).toUpperCase()
      : 'Tạo mới';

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
            <span className="truncate">{petInfo.name}</span>
            {isEditing ? (
              <GroomingStatusBadge status={watchStatus || 'PENDING'} />
            ) : (
              <span className="border-primary-500/20 bg-primary-500/10 text-primary-600 dark:text-primary-400 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold">
                <PawPrint size={12} /> Tạo mới
              </span>
            )}
            <span className="border-border bg-background-tertiary text-foreground-muted rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
              {sessionLabel}
            </span>
          </span>
        }
        description={petInfo.label || undefined}
        footer={
          activeTab === 'info' ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {canDeleteSession ? (
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirmDialog('Bạn có chắc muốn xóa phiên này?')) {
                        deleteMutation.mutate();
                      }
                    }}
                    disabled={deleteMutation.isPending}
                    className={`${uiButtonSecondaryClass} border-error/25 text-error hover:bg-error/10`}
                  >
                    <Trash2 size={15} />
                    Xóa
                  </button>
                ) : null}
                {canCancelSession ? (
                  <button
                    type="button"
                    onClick={() => setShowCancelModal(true)}
                    disabled={cancelSessionMutation.isPending}
                    className={uiButtonDangerClass}
                  >
                    <XCircle size={15} />
                    Hủy phiếu
                  </button>
                ) : null}
                {isEditing &&
                activeSession?.status === 'CANCELLED' &&
                hasAnyPermission(['grooming.update']) ? (
                  <button
                    type="button"
                    disabled={revertCancelMutation.isPending}
                    onClick={() => revertCancelMutation.mutate()}
                    className={`${uiButtonSecondaryClass} border-amber-500/35 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300`}
                  >
                    <RefreshCw
                      size={14}
                      className={revertCancelMutation.isPending ? 'animate-spin' : ''}
                    />
                    Hoàn hủy
                  </button>
                ) : null}
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {isEditing && activeSession ? (
                  <button
                    type="button"
                    title="In phiếu grooming"
                    onClick={() =>
                      printGroomingSession(
                        {
                          session: activeSession,
                          shopName: printConfigQuery.data?.shopName,
                          shopAddress: printConfigQuery.data?.shopAddress,
                          shopPhone: printConfigQuery.data?.shopPhone,
                          branchName: activeSession.branch?.name,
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
                {canUpdateSession ? (
                  <button
                    type="submit"
                    form="grooming-form"
                    disabled={saveMutation.isPending}
                    className={uiButtonPrimaryClass}
                  >
                    <Save size={15} className={saveMutation.isPending ? 'animate-pulse' : ''} />
                    {saveMutation.isPending ? 'Đang lưu...' : 'Lưu'}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex w-full items-center justify-end gap-2">
              <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
                Đóng
              </button>
            </div>
          )
        }
      >
        {activeSession || (isEditing && activeSession) ? (
          <div className="border-border bg-background-base/50 -mx-5 -mt-4 mb-4 flex items-center justify-between gap-2 border-b px-5">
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
          </div>
        ) : null}

        {activeTab === 'history' && activeSession ? (
          <HistorySection timeline={activeSession.timeline || []} />
        ) : (
          <form
            id="grooming-form"
            onSubmit={handleSubmit((data) => saveMutation.mutate(data))}
            className="space-y-4"
          >
            {mode === 'create' && (
              <FormField
                label="Chọn thú cưng"
                htmlFor="grooming-pet-select"
                required
                error={errors.petId?.message}
              >
                <select id="grooming-pet-select" {...register('petId')} className={uiSelectClass}>
                  <option value="">-- Chọn thú cưng --</option>
                  {pets.map((pet) => (
                    <option key={pet.id} value={pet.id}>
                      {pet.name} · {pet.customer?.fullName || 'Khách lẻ'}
                    </option>
                  ))}
                </select>
              </FormField>
            )}

            {(mode === 'detail' || watchPetId) && (
              <>
                <FormGrid cols={3}>
                  <div className="border-border bg-background-base group relative min-w-0 rounded-xl border p-3.5">
                    <div className="text-foreground-muted mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <UserRound size={13} /> Khách hàng
                      </span>
                      {petInfo.customerId && (
                        <Link
                          href={`/customers/${petInfo.customerId}`}
                          target="_blank"
                          className="text-primary-600 transition-opacity hover:underline sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          Chi tiết
                        </Link>
                      )}
                    </div>
                    <p className="text-foreground-base truncate text-[13.5px] font-semibold">
                      {petInfo.customerName}
                    </p>
                    <p className="text-foreground-muted mt-1 text-xs">
                      SĐT:{' '}
                      <span className="text-foreground-base font-medium tabular-nums">
                        {petInfo.customerPhone}
                      </span>
                    </p>
                  </div>

                  <div className="border-border bg-background-base group relative min-w-0 rounded-xl border p-3.5">
                    <div className="text-foreground-muted mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <Tag size={13} /> Mã thú cưng
                      </span>
                      {petInfo.petId && (
                        <Link
                          href={`/pets/${petInfo.petId}`}
                          target="_blank"
                          className="text-primary-600 transition-opacity hover:underline sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          Chi tiết
                        </Link>
                      )}
                    </div>
                    <p className="text-foreground-base truncate font-mono text-[13.5px] font-semibold tabular-nums">
                      {petInfo.code}
                    </p>
                    <p className="text-foreground-muted mt-1 truncate text-xs">
                      Tên: <span className="text-foreground-base font-medium">{petInfo.name}</span>
                    </p>
                  </div>

                  <div className="border-border bg-background-base group relative min-w-0 rounded-xl border p-3.5">
                    <div className="text-foreground-muted mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <ClipboardList size={13} /> Đơn hàng
                      </span>
                      {isEditing && activeSession?.order && canReadOrders && (
                        <Link
                          href={`/orders/${activeSession.order.orderNumber}`}
                          target="_blank"
                          className="text-primary-600 flex items-center gap-1 text-xs font-semibold hover:underline"
                        >
                          <ArrowUpRight size={13} />
                          {activeSession.order.orderNumber}
                        </Link>
                      )}
                    </div>
                    {isEditing ? (
                      <div className="text-foreground-muted space-y-0.5 text-xs">
                        <p>
                          Tạo lúc:{' '}
                          <span className="text-foreground-base font-medium tabular-nums">
                            {formatGroomingDateTime(activeSession!.createdAt)}
                          </span>
                        </p>
                        {activeSession!.branch && (
                          <p className="truncate">
                            CN:{' '}
                            <span className="text-foreground-base font-medium">
                              {activeSession!.branch.name}
                            </span>
                          </p>
                        )}
                        {activeSession!.order?.staff && (
                          <p className="truncate">
                            Thu ngân:{' '}
                            <span className="text-foreground-base font-medium">
                              {activeSession!.order.staff.fullName}
                            </span>
                          </p>
                        )}
                        {!activeSession!.order && (
                          <p className="text-foreground-muted italic">Chưa liên kết đơn POS</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-foreground-muted text-xs italic">Chưa có thông tin</p>
                    )}
                  </div>
                </FormGrid>

                <FormSection title="Thông tin dịch vụ" icon={<Scissors size={14} />}>
                  <FormGrid cols={2}>
                    {!isLinkedToOrder ? (
                      <FormField label="Mã gói / Package" htmlFor="grooming-package-select">
                        <select
                          id="grooming-package-select"
                          {...register('packageCode')}
                          disabled={!canUpdateSession || isLinkedToOrder}
                          className={uiSelectClass}
                        >
                          <option value="">-- Không chọn (Tự nhập giá) --</option>
                          {availablePackages.map((pkg: { code: string; label: string }) => (
                            <option key={pkg.code} value={pkg.code}>
                              {pkg.label}
                            </option>
                          ))}
                        </select>
                      </FormField>
                    ) : null}

                    <div className="min-w-0 space-y-1.5">
                      <span className="text-foreground-secondary block text-[12.5px] font-semibold leading-none">
                        Nhân viên phụ trách
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-[160px] flex-1">
                          <input
                            type="text"
                            disabled={!canUpdateSession}
                            placeholder="Tìm nhân viên..."
                            value={searchStaff}
                            onFocus={() => setShowStaffDropdown(true)}
                            onBlur={() => setTimeout(() => setShowStaffDropdown(false), 200)}
                            onChange={(e) => setSearchStaff(e.target.value)}
                            className={uiInputClass}
                          />
                          {showStaffDropdown && (
                            <div className="custom-scrollbar border-border bg-background-secondary absolute left-0 z-20 mt-1 max-h-48 w-full overflow-auto rounded-xl border p-1 text-sm shadow-xl">
                              {staffOptions
                                .filter(
                                  (s) =>
                                    s.fullName.toLowerCase().includes(searchStaff.toLowerCase()) &&
                                    !selectedStaffIds.includes(s.id),
                                )
                                .map((staff) => (
                                  <div
                                    key={staff.id}
                                    onClick={async () => {
                                      setSelectedStaffIds((prev) => [...prev, staff.id]);
                                      setSearchStaff('');
                                    }}
                                    className="text-foreground-base hover:bg-background-tertiary cursor-pointer rounded-lg px-3 py-1.5 text-[13px] transition-colors"
                                  >
                                    {staff.fullName}
                                  </div>
                                ))}
                              {staffOptions.filter(
                                (s) =>
                                  s.fullName.toLowerCase().includes(searchStaff.toLowerCase()) &&
                                  !selectedStaffIds.includes(s.id),
                              ).length === 0 && (
                                <div className="text-foreground-muted px-3 py-2 text-center text-xs">
                                  Không có kết quả
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {isEditing &&
                          (activeSession?.status === 'COMPLETED' ||
                            activeSession?.status === 'RETURNED') && (
                            <div className="border-input-border bg-background-base flex h-9 shrink-0 items-center gap-0.5 rounded-lg border p-0.5">
                              <button
                                type="button"
                                disabled={contactStatusMutation.isPending}
                                onClick={() => contactStatusMutation.mutate('UNCALLED')}
                                className={`h-full rounded-md px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  (activeSession?.contactStatus ?? 'UNCALLED') === 'UNCALLED'
                                    ? 'shadow-xs bg-amber-500 text-white'
                                    : 'text-foreground-muted hover:text-foreground-base'
                                }`}
                              >
                                Chưa gọi
                              </button>
                              <button
                                type="button"
                                disabled={contactStatusMutation.isPending}
                                onClick={() => contactStatusMutation.mutate('CALLED')}
                                className={`h-full rounded-md px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  (activeSession?.contactStatus ?? 'UNCALLED') === 'CALLED'
                                    ? 'shadow-xs bg-emerald-600 text-white'
                                    : 'text-foreground-muted hover:text-foreground-base'
                                }`}
                              >
                                Đã gọi
                              </button>
                            </div>
                          )}
                      </div>

                      {selectedStaffIds.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {selectedStaffIds.map((id) => {
                            const st = staffOptions.find((s) => s.id === id);
                            return st ? (
                              <div
                                key={id}
                                className="bg-primary-500/12 text-primary-700 dark:text-primary-300 flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                              >
                                <span>{st.fullName}</span>
                                {canUpdateSession && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedStaffIds((prev) => prev.filter((p) => p !== id))
                                    }
                                    className="hover:text-primary-900 dark:hover:text-primary-100"
                                  >
                                    <X size={12} />
                                  </button>
                                )}
                              </div>
                            ) : null;
                          })}
                        </div>
                      )}
                    </div>

                    {!isLinkedToOrder ? (
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="grooming-price-input"
                            className="text-foreground-secondary inline-flex items-center gap-1.5 text-[12.5px] font-semibold leading-none"
                          >
                            <Tag size={13} /> Giá dịch vụ
                          </label>
                          {mode === 'create' && watchPackageCode && (
                            <button
                              type="button"
                              disabled={calculateMutation.isPending}
                              onClick={() => calculateMutation.mutate()}
                              className="text-primary-600 hover:text-primary-700 transition-colors"
                              title="Tính lại giá"
                            >
                              <RefreshCw
                                size={13}
                                className={calculateMutation.isPending ? 'animate-spin' : ''}
                              />
                            </button>
                          )}
                        </div>
                        <input
                          id="grooming-price-input"
                          type="text"
                          value={
                            displayedPrice !== undefined
                              ? new Intl.NumberFormat('vi-VN').format(displayedPrice)
                              : ''
                          }
                          onChange={(e) => {
                            if (isLinkedToOrder) return;
                            const raw = e.target.value.replace(/[^0-9]/g, '');
                            setValue('price', raw ? Number(raw) : undefined, { shouldDirty: true });
                          }}
                          disabled={!canUpdateSession || isLinkedToOrder}
                          placeholder="0"
                          className={`${uiInputClass} text-right font-semibold tabular-nums`}
                        />
                        {errors.price && (
                          <p className="text-[11.5px] font-medium text-red-500">
                            {errors.price.message}
                          </p>
                        )}
                      </div>
                    ) : null}

                    {!isLinkedToOrder ? (
                      <FormField
                        label={isLinkedToOrder ? 'Chiết khấu' : 'Phụ phí'}
                        htmlFor="grooming-surcharge-input"
                        error={errors.surcharge?.message}
                      >
                        <input
                          id="grooming-surcharge-input"
                          type="text"
                          value={
                            displayedAdjustment !== undefined && displayedAdjustment !== 0
                              ? new Intl.NumberFormat('vi-VN').format(displayedAdjustment)
                              : ''
                          }
                          onChange={(e) => {
                            if (isLinkedToOrder) return;
                            const raw = e.target.value.replace(/[^0-9]/g, '');
                            setValue('surcharge', raw ? Number(raw) : undefined, {
                              shouldDirty: true,
                            });
                          }}
                          disabled={!canUpdateSession || isLinkedToOrder}
                          placeholder="0"
                          className={`${uiInputClass} text-right font-semibold tabular-nums`}
                        />
                      </FormField>
                    ) : null}

                    <div className="border-primary-500/20 bg-primary-500/5 space-y-2.5 rounded-xl border px-3.5 py-3 md:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-foreground-base text-[13px] font-semibold">
                          Chi tiết phiếu
                        </span>
                        <span className="text-foreground-muted text-[11.5px] italic">
                          {isLinkedToOrder
                            ? 'Chỉ xem — sửa dịch vụ tại đơn POS'
                            : 'Cập nhật tự động theo phiếu'}
                        </span>
                      </div>

                      {spaServiceLines.length > 0 ? (
                        <div className="space-y-2">
                          {spaServiceLines.map((line, idx) => (
                            <SpaServiceLineRow
                              key={line.key}
                              line={line}
                              index={idx + 1}
                              disabled={!canUpdateSession}
                              onQuantityChange={
                                !isLinkedToOrder && line.source === 'draft' && line.role === 'EXTRA'
                                  ? (quantity) => updateExtraQuantity(line.pricingRuleId, quantity)
                                  : undefined
                              }
                              onRemove={
                                !isLinkedToOrder && line.source === 'draft' && line.role === 'EXTRA'
                                  ? () => removeExtraService(line.pricingRuleId)
                                  : undefined
                              }
                            />
                          ))}

                          {hasMultipleMainServices ? (
                            <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                              Phiếu này đang có nhiều dòng dịch vụ chính từ dữ liệu đơn cũ. Hệ thống
                              hiển thị tất cả để tránh mất thông tin.
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="border-border text-foreground-muted rounded-lg border border-dashed px-4 py-3 text-center text-[13px]">
                          {isLinkedToOrder
                            ? 'Chưa đồng bộ được dòng dịch vụ từ đơn POS.'
                            : 'Chưa có dịch vụ nào trên phiếu.'}
                        </div>
                      )}
                    </div>

                    <FormField
                      label="Ghi chú"
                      htmlFor="grooming-notes-input"
                      className="md:col-span-2"
                    >
                      <input
                        id="grooming-notes-input"
                        type="text"
                        {...register('notes')}
                        disabled={!canUpdateSession}
                        placeholder="Lưu ý về thú cưng, yêu cầu khách, ghi chú nội bộ..."
                        className={uiInputClass}
                      />
                    </FormField>
                  </FormGrid>
                </FormSection>
              </>
            )}

            {!isLinkedToOrder && (mode === 'create' || activeSession) && (
              <FormSection
                title="Dịch vụ khác"
                description="Có thể chọn nhiều dịch vụ"
                icon={<ClipboardList size={14} />}
              >
                {availableExtraRules.length > 0 ? (
                  <FormGrid cols={2}>
                    {availableExtraRules.map((rule) => {
                      const selected = selectedExtraServices.some(
                        (service) => service.pricingRuleId === rule.id,
                      );
                      return (
                        <button
                          key={rule.id}
                          type="button"
                          disabled={!canUpdateSession || selected}
                          onClick={() => addExtraService(rule)}
                          className="border-border bg-background-base hover:border-primary-500 flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          <span className="min-w-0">
                            <span className="text-foreground-base block truncate text-[13px] font-medium">
                              {rule.packageCode}
                            </span>
                            <span className="text-foreground-muted text-[11px]">
                              {rule.durationMinutes
                                ? `${rule.durationMinutes} phút`
                                : 'Dịch vụ thêm'}
                            </span>
                          </span>
                          <span className="text-foreground-base shrink-0 text-xs font-semibold tabular-nums">
                            {new Intl.NumberFormat('vi-VN').format(rule.price)}
                          </span>
                        </button>
                      );
                    })}
                  </FormGrid>
                ) : (
                  <div className="border-border text-foreground-muted rounded-lg border border-dashed px-4 py-3 text-center text-[13px]">
                    Chưa có dịch vụ Khác phù hợp.
                  </div>
                )}

                {selectedExtraServices.length > 0 && spaServiceLines.length < 0 ? (
                  <div className="space-y-2 pt-2">
                    {selectedExtraServices.map((service) => (
                      <div
                        key={service.pricingRuleId ?? service.name}
                        className="border-border/60 bg-background-base grid grid-cols-[minmax(0,1fr)_80px_100px_32px] items-center gap-2 rounded-lg border px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-foreground-base truncate text-[13px] font-medium">
                            {service.name}
                          </p>
                          <p className="text-foreground-muted text-[11px] tabular-nums">
                            {new Intl.NumberFormat('vi-VN').format(service.price)} / lần
                          </p>
                        </div>
                        <input
                          type="number"
                          min={1}
                          value={service.quantity ?? 1}
                          disabled={!canUpdateSession}
                          onChange={(event) =>
                            updateExtraQuantity(service.pricingRuleId, Number(event.target.value))
                          }
                          className={`${uiInputClass} h-8 px-2 text-center text-xs tabular-nums`}
                        />
                        <div className="text-foreground-base text-right text-xs font-semibold tabular-nums">
                          {new Intl.NumberFormat('vi-VN', {
                            style: 'currency',
                            currency: 'VND',
                            maximumFractionDigits: 0,
                          }).format(service.price * (service.quantity ?? 1))}
                        </div>
                        <button
                          type="button"
                          disabled={!canUpdateSession}
                          onClick={() => removeExtraService(service.pricingRuleId)}
                          className="text-error hover:bg-error/10 inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    <div className="border-primary-500/20 bg-primary-500/5 flex items-center justify-between rounded-lg border px-4 py-2.5">
                      <span className="text-foreground-muted text-[13px] font-medium">
                        Tổng phiếu
                      </span>
                      <span className="text-foreground-base text-sm font-semibold tabular-nums">
                        {new Intl.NumberFormat('vi-VN', {
                          style: 'currency',
                          currency: 'VND',
                          maximumFractionDigits: 0,
                        }).format(standaloneTotal)}
                      </span>
                    </div>
                  </div>
                ) : null}
              </FormSection>
            )}
          </form>
        )}
      </AppDialog>

      <CancelNotesModal
        isOpen={showCancelModal}
        session={activeSession ?? session ?? undefined}
        title="Hủy phiếu SPA"
        placeholder="VD: Khách báo bận, Không liên lạc được..."
        onClose={() => setShowCancelModal(false)}
        onConfirm={(notes) => cancelSessionMutation.mutate(notes)}
      />
    </>
  );
}
