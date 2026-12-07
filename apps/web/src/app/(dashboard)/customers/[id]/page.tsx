'use client';

import dynamic from 'next/dynamic';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Edit2,
  History,
  Mail,
  MapPin,
  MinusCircle,
  PawPrint,
  Phone,
  Plus,
  PlusCircle,
  Receipt,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { customerApi } from '@/lib/api/customer.api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { AppDialog } from '@/components/ui/app-dialog';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  FormField,
  FormSection,
  FormWorkspace,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import {
  DenseDataTable,
  EmptyState,
  getPriorityCellClass,
  toolbarPrimaryButtonClass,
  type DenseColumnDef,
} from '@/components/ui/dense-data-table';
import { cn } from '@/lib/utils';

const CustomerFormModal = dynamic(
  () => import('../_components/customer-form-modal').then((mod) => mod.CustomerFormModal),
  { ssr: false },
);

const PetFormModal = dynamic(
  () => import('../../pets/_components/pet-form-modal').then((mod) => mod.PetFormModal),
  { ssr: false },
);

// ── Tier config ────────────────────────────────────────────────────────────────
const TIER_CONFIG: Record<string, { label: string; badgeClass: string; barColor: string }> = {
  BRONZE: {
    label: 'Đồng',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    barColor: 'bg-amber-500',
  },
  SILVER: {
    label: 'Bạc',
    badgeClass: 'border-slate-400/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    barColor: 'bg-slate-400',
  },
  GOLD: {
    label: 'Vàng',
    badgeClass: 'border-yellow-500/35 bg-yellow-500/12 text-yellow-700 dark:text-yellow-300',
    barColor: 'bg-yellow-500',
  },
  DIAMOND: {
    label: 'Kim cương',
    badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
    barColor: 'bg-sky-500',
  },
};

const POINT_SOURCE_LABELS: Record<string, string> = {
  EXCEL_IMPORT: 'Nhập Excel',
  MANUAL_ADJUSTMENT: 'Điều chỉnh tay',
  ORDER_EARN: 'Tích điểm đơn hàng',
  ORDER_REDEEM: 'Đổi điểm đơn hàng',
};

const ORDER_COLUMNS: DenseColumnDef[] = [
  { id: 'orderNumber', label: 'Mã đơn', width: 'w-[140px]', priority: 1 },
  { id: 'date', label: 'Ngày tạo', width: 'w-[120px]', priority: 2 },
  { id: 'total', label: 'Tổng tiền', width: 'w-[140px]', align: 'right', priority: 1 },
  { id: 'status', label: 'Trạng thái', width: 'w-[130px]', align: 'center', priority: 2 },
  { id: 'payment', label: 'Thanh toán', width: 'w-[120px]', align: 'center', priority: 1 },
];

const POINT_COLUMNS: DenseColumnDef[] = [
  { id: 'date', label: 'Thời gian', width: 'w-[116px]', priority: 1 },
  { id: 'delta', label: 'Thay đổi', width: 'w-[100px]', align: 'right', priority: 1 },
  { id: 'balance', label: 'Số dư', width: 'w-[130px]', align: 'right', priority: 2 },
  { id: 'source', label: 'Nguồn', width: 'w-[160px]', priority: 2 },
  { id: 'actor', label: 'Người thao tác', width: 'w-[150px]', priority: 3 },
  { id: 'reason', label: 'Lý do', minWidth: 'min-w-[180px]', priority: 3 },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (n?: number) => (n ?? 0).toLocaleString('vi-VN') + ' đ';
const ymd = (d?: string) =>
  d
    ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
const displayPoints = (points?: number | null) => Math.max(0, Number(points ?? 0) || 0);

function StatCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'default' | 'primary' | 'amber' | 'danger';
}) {
  const valueClass =
    tone === 'primary'
      ? 'text-primary-600 dark:text-primary-400'
      : tone === 'amber'
        ? 'text-amber-600 dark:text-amber-400'
        : tone === 'danger'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-foreground-base';

  return (
    <div className="border-border bg-background-secondary min-w-0 rounded-xl border px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <p className="text-foreground-muted text-[11.5px] font-medium">{label}</p>
      <p
        className={cn('mt-1 truncate text-[18px] font-bold tabular-nums leading-tight', valueClass)}
      >
        {value}
      </p>
      {sub ? <p className="text-foreground-muted mt-0.5 truncate text-[11px]">{sub}</p> : null}
    </div>
  );
}

function InfoItem({
  icon: Icon,
  label,
  value,
  isZalo = false,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value?: string | null;
  isZalo?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
      <Icon size={13} className="text-foreground-muted shrink-0" />
      <span className="text-foreground-muted shrink-0">{label}:</span>
      <span className="text-foreground-base truncate font-medium">{value || '—'}</span>
      {isZalo && value ? (
        <span className="shrink-0 rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
          Zalo
        </span>
      ) : null}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAnyPermission, hasPermission, hasRole, isLoading: isAuthLoading } = useAuthorization();
  const canReadCustomers = hasAnyPermission(['customer.read.all', 'customer.read.assigned']);
  const canUpdateCustomer = hasPermission('customer.update');
  const canAdjustPoints = hasRole(['SUPER_ADMIN', 'ADMIN']);
  const canCreatePet = hasPermission('pet.create');
  const canReadOrders = hasAnyPermission(['order.read.all', 'order.read.assigned']);

  const [activeTab, setActiveTab] = useState('pets');
  const [editOpen, setEditOpen] = useState(false);
  const [petFormOpen, setPetFormOpen] = useState(false);
  const [pointAdjustOpen, setPointAdjustOpen] = useState(false);
  const [pointDelta, setPointDelta] = useState('');
  const [pointReason, setPointReason] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['customer', id],
    queryFn: () => customerApi.getCustomer(id),
    enabled: !!id,
  });

  const pointHistoryQuery = useQuery({
    queryKey: ['customer-point-history', id],
    queryFn: () => customerApi.getPointHistory(id),
    enabled: !!id && canReadCustomers,
  });

  const adjustPointsMutation = useMutation({
    mutationFn: (payload: { delta: number; reason?: string }) =>
      customerApi.adjustPoints(id, payload),
    onSuccess: () => {
      toast.success('Đã điều chỉnh điểm khách hàng');
      setPointDelta('');
      setPointReason('');
      setPointAdjustOpen(false);
      queryClient.invalidateQueries({ queryKey: ['customer', id] });
      queryClient.invalidateQueries({ queryKey: ['customer-point-history', id] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Không thể điều chỉnh điểm');
    },
  });

  const customer = data?.data as any;
  const pointHistory = pointHistoryQuery.data?.data ?? [];

  const visibleTabs = useMemo<PageTabItem[]>(() => {
    const items: PageTabItem[] = [
      { id: 'pets', label: 'Thú cưng', icon: PawPrint, badge: customer?.pets?.length ?? 0 },
    ];
    if (canReadOrders) {
      items.push({
        id: 'orders',
        label: 'Lịch sử mua hàng',
        icon: ShoppingBag,
        badge: customer?.orders?.length ?? 0,
      });
    }
    items.push({ id: 'points', label: 'Lịch sử điểm', icon: History, badge: pointHistory.length });
    return items;
  }, [canReadOrders, customer?.orders?.length, customer?.pets?.length, pointHistory.length]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadCustomers) {
      router.replace('/dashboard');
    }
  }, [canReadCustomers, isAuthLoading, router]);

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(visibleTabs[0]?.id ?? 'pets');
    }
  }, [activeTab, visibleTabs]);

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-[60vh] items-center justify-center gap-3 text-sm">
        <div className="border-border border-t-primary-500 h-5 w-5 animate-spin rounded-full border-2" />
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadCustomers) {
    return (
      <div className="text-foreground-muted flex h-[60vh] items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  if (isLoading) {
    return (
      <FormWorkspace>
        <div className="bg-background-secondary h-28 animate-pulse rounded-xl" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-background-secondary h-20 animate-pulse rounded-xl" />
          ))}
        </div>
        <div className="bg-background-secondary h-72 animate-pulse rounded-xl" />
      </FormWorkspace>
    );
  }

  if (error || !customer) {
    return (
      <div className="text-foreground-muted flex h-[60vh] flex-col items-center justify-center gap-3">
        <AlertCircle size={40} className="text-rose-500/60" />
        <p className="text-foreground-base text-base font-semibold">Không tìm thấy khách hàng</p>
        <button type="button" onClick={() => router.back()} className={uiButtonSecondaryClass}>
          <ArrowLeft size={14} />
          Quay lại danh sách
        </button>
      </div>
    );
  }

  const tier = TIER_CONFIG[customer?.tier] ?? TIER_CONFIG.BRONZE;
  const customerPoints = displayPoints(customer.points);
  const parsedPointDelta = Number(pointDelta);
  const canSubmitPointAdjustment =
    canAdjustPoints &&
    Number.isInteger(parsedPointDelta) &&
    parsedPointDelta !== 0 &&
    !adjustPointsMutation.isPending;

  const submitPointAdjustment = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmitPointAdjustment) return;
    adjustPointsMutation.mutate({
      delta: parsedPointDelta,
      reason: pointReason.trim() || undefined,
    });
  };

  return (
    <div className="bg-background-base flex min-h-full w-full min-w-0 flex-col">
      {/* Sticky top tabs */}
      <PageTabs
        tabs={visibleTabs}
        activeTab={activeTab}
        onChange={setActiveTab}
        rightSlot={
          <Link
            href="/customers"
            className="border-input-border bg-background-base text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors"
          >
            <ArrowLeft size={12} />
            Danh sách khách hàng
          </Link>
        }
      />

      <FormWorkspace>
        {/* Mobile breadcrumb */}
        <div className="flex items-center justify-between gap-2 xl:hidden">
          <button
            type="button"
            onClick={() => router.push('/customers')}
            className="text-foreground-muted hover:text-foreground-base inline-flex items-center gap-1.5 text-[12.5px] font-medium transition-colors"
          >
            <ArrowLeft size={14} />
            Khách hàng /{' '}
            <span className="text-foreground-base font-semibold">{customer.fullName}</span>
          </button>
        </div>

        {/* Hero summary card */}
        <section className="border-border bg-background-secondary overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="border-border flex flex-wrap items-center justify-between gap-4 border-b px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="bg-primary-600 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white">
                {customer.fullName?.charAt(0)?.toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-foreground-base truncate text-[17px] font-bold leading-snug">
                    {customer.fullName}
                  </h1>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                      tier.badgeClass,
                    )}
                  >
                    <Star size={10} />
                    {tier.label}
                  </span>
                  {customer.isActive !== false ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <BadgeCheck size={11} />
                      Hoạt động
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      Vô hiệu
                    </span>
                  )}
                </div>
                <div className="text-foreground-muted mt-0.5 font-mono text-[12px]">
                  {customer.customerCode || '—'} · id:{customer.id?.substring(0, 8)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canCreatePet ? (
                <button
                  type="button"
                  onClick={() => setPetFormOpen(true)}
                  className={uiButtonSecondaryClass}
                >
                  <Plus size={14} />
                  Thêm thú cưng
                </button>
              ) : null}
              {canUpdateCustomer ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className={uiButtonPrimaryClass}
                >
                  <Edit2 size={14} />
                  Chỉnh sửa
                </button>
              ) : null}
            </div>
          </div>

          <div className="bg-background-base/60 grid grid-cols-1 gap-2.5 px-4 py-3 sm:grid-cols-2 lg:grid-cols-5">
            <InfoItem icon={Phone} label="SĐT" value={customer.phone} isZalo />
            <InfoItem icon={Mail} label="Email" value={customer.email} />
            <InfoItem icon={MapPin} label="Địa chỉ" value={customer.address} />
            <InfoItem icon={Receipt} label="MST" value={customer.taxCode} />
            <InfoItem icon={Calendar} label="Ngày tạo" value={ymd(customer.createdAt)} />
          </div>
        </section>

        {/* Stats row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Tổng chi tiêu"
            value={fmt(customer.totalSpent)}
            sub="Toàn thời gian"
            tone="primary"
          />
          <StatCard
            label="Chi tiêu 6 tháng"
            value={fmt(customer.periodSpent)}
            sub={`Hạng hiện tại: ${tier.label}`}
          />
          <StatCard
            label="Điểm còn lại"
            value={`${customerPoints.toLocaleString('vi-VN')} điểm`}
            sub={`Đã dùng ${(customer.pointsUsed ?? 0).toLocaleString('vi-VN')} điểm`}
            tone="amber"
          />
          <StatCard
            label="Công nợ"
            value={fmt(customer.debt)}
            sub={`${customer.totalOrders ?? 0} đơn đã ghi nhận`}
            tone={(customer.debt ?? 0) > 0 ? 'danger' : 'default'}
          />
        </div>

        {/* Active Tab Content */}
        {activeTab === 'pets' ? (
          <FormSection
            title={`Thú cưng (${customer.pets?.length || 0})`}
            description="Danh sách thú cưng gắn với hồ sơ khách hàng này"
            icon={<PawPrint size={15} />}
            actions={
              canCreatePet ? (
                <button
                  type="button"
                  onClick={() => setPetFormOpen(true)}
                  className={toolbarPrimaryButtonClass}
                >
                  <Plus size={14} />
                  Thêm thú cưng
                </button>
              ) : null
            }
          >
            {!customer.pets?.length ? (
              <EmptyState
                icon={<PawPrint size={18} strokeWidth={1.75} />}
                title="Chưa có thú cưng nào"
                description="Thêm thú cưng để theo dõi cân nặng, tiêm phòng và gợi ý gói dịch vụ."
                action={
                  canCreatePet ? (
                    <button
                      type="button"
                      onClick={() => setPetFormOpen(true)}
                      className={toolbarPrimaryButtonClass}
                    >
                      <Plus size={14} />
                      Thêm thú cưng đầu tiên
                    </button>
                  ) : null
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {customer.pets.map((pet: any) => (
                  <Link
                    key={pet.id}
                    href={`/pets?petId=${encodeURIComponent(pet.petCode || pet.id)}`}
                    className="border-border bg-background-base hover:border-primary-500/50 hover:bg-background-tertiary/40 group flex flex-col gap-3 rounded-xl border p-3.5 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
                        <PawPrint size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-foreground-base group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate text-[14px] font-bold">
                          {pet.name}
                        </p>
                        <p className="text-foreground-muted truncate text-[12px]">
                          {pet.species} · {pet.breed || 'Chưa xác định'}
                        </p>
                      </div>
                    </div>
                    <div className="border-border bg-background-secondary flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[12px]">
                      <span className="text-foreground-secondary flex items-center gap-1">
                        <span
                          className={
                            pet.gender === 'MALE'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-pink-500'
                          }
                        >
                          {pet.gender === 'MALE' ? '♂' : '♀'}
                        </span>
                        {pet.gender === 'MALE' ? 'Đực' : 'Cái'}
                      </span>
                      <span className="text-primary-700 dark:text-primary-400 font-mono text-[11.5px] font-semibold">
                        {pet.petCode}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </FormSection>
        ) : null}

        {activeTab === 'orders' && canReadOrders ? (
          <FormSection
            title={`Lịch sử mua hàng (${customer.orders?.length || 0})`}
            icon={<ShoppingBag size={15} />}
            noPadding
          >
            <DenseDataTable
              columns={ORDER_COLUMNS}
              isEmpty={!customer.orders?.length}
              className="rounded-none rounded-b-xl border-0 shadow-none"
              emptyState={
                <EmptyState
                  icon={<ShoppingBag size={18} strokeWidth={1.75} />}
                  title="Chưa có đơn hàng nào"
                  description="Các đơn hàng của khách hàng này sẽ hiển thị tại đây."
                />
              }
            >
              {(customer.orders ?? []).map((o: any) => (
                <tr
                  key={o.id}
                  onClick={() => router.push(`/orders/${o.id}`)}
                  className="bg-background-secondary hover:bg-table-row-hover h-[36px] cursor-pointer transition-colors"
                >
                  <td className="border-border/60 whitespace-nowrap border-b border-r px-2.5 py-1.5">
                    <Link
                      href={`/orders/${o.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-primary-700 dark:text-primary-400 font-mono text-[12.5px] font-bold hover:underline"
                    >
                      {o.orderNumber}
                    </Link>
                  </td>
                  <td
                    className={cn(
                      'border-border/60 text-foreground-secondary whitespace-nowrap border-b border-r px-2.5 py-1.5 text-[12.5px] tabular-nums',
                      getPriorityCellClass(2),
                    )}
                  >
                    {ymd(o.createdAt)}
                  </td>
                  <td className="border-border/60 text-foreground-base whitespace-nowrap border-b border-r px-2.5 py-1.5 text-right text-[13px] font-semibold tabular-nums">
                    {fmt(o.total)}
                  </td>
                  <td
                    className={cn(
                      'border-border/60 whitespace-nowrap border-b border-r px-2.5 py-1.5 text-center',
                      getPriorityCellClass(2),
                    )}
                  >
                    <span className="inline-flex rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      {o.status}
                    </span>
                  </td>
                  <td className="border-border/60 whitespace-nowrap border-b px-2.5 py-1.5 text-center">
                    <span
                      className={cn(
                        'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                        o.paymentStatus === 'PAID'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
                      )}
                    >
                      {o.paymentStatus === 'PAID' ? 'Đã TT' : 'Chưa TT'}
                    </span>
                  </td>
                </tr>
              ))}
            </DenseDataTable>
          </FormSection>
        ) : null}

        {activeTab === 'points' ? (
          <FormSection
            title="Lịch sử điểm"
            description={`Số dư hiện tại: ${customerPoints.toLocaleString('vi-VN')} điểm`}
            icon={<History size={15} />}
            actions={
              canAdjustPoints ? (
                <button
                  type="button"
                  onClick={() => setPointAdjustOpen(true)}
                  className={toolbarPrimaryButtonClass}
                >
                  <Edit2 size={13} />
                  Sửa điểm
                </button>
              ) : null
            }
            noPadding
          >
            <DenseDataTable
              columns={POINT_COLUMNS}
              isLoading={pointHistoryQuery.isLoading}
              isEmpty={!pointHistoryQuery.isLoading && !pointHistory.length}
              className="rounded-none rounded-b-xl border-0 shadow-none"
              emptyState={
                <EmptyState
                  icon={<History size={18} strokeWidth={1.75} />}
                  title="Chưa có lịch sử điều chỉnh điểm"
                  description="Các giao dịch tích điểm, đổi điểm hoặc điều chỉnh thủ công sẽ hiển thị tại đây."
                />
              }
            >
              {pointHistory.map((entry: any) => (
                <tr
                  key={entry.id}
                  className="bg-background-secondary hover:bg-table-row-hover h-[36px] transition-colors"
                >
                  <td className="border-border/60 text-foreground-secondary whitespace-nowrap border-b border-r px-2.5 py-1.5 text-[12.5px] tabular-nums">
                    {ymd(entry.createdAt)}
                  </td>
                  <td className="border-border/60 whitespace-nowrap border-b border-r px-2.5 py-1.5 text-right text-[13px] font-semibold tabular-nums">
                    <span
                      className={
                        entry.delta > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }
                    >
                      {entry.delta > 0 ? '+' : ''}
                      {entry.delta}
                    </span>
                  </td>
                  <td
                    className={cn(
                      'border-border/60 text-foreground-base whitespace-nowrap border-b border-r px-2.5 py-1.5 text-right font-mono text-[12px] tabular-nums',
                      getPriorityCellClass(2),
                    )}
                  >
                    {entry.balanceBefore} → {entry.balanceAfter}
                  </td>
                  <td
                    className={cn(
                      'border-border/60 whitespace-nowrap border-b border-r px-2.5 py-1.5',
                      getPriorityCellClass(2),
                    )}
                  >
                    <span className="inline-flex rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      {POINT_SOURCE_LABELS[entry.source] ?? entry.source}
                    </span>
                  </td>
                  <td
                    className={cn(
                      'border-border/60 text-foreground-secondary whitespace-nowrap border-b border-r px-2.5 py-1.5 text-[12.5px]',
                      getPriorityCellClass(3),
                    )}
                  >
                    {entry.actor?.fullName || entry.actor?.name || 'Hệ thống'}
                  </td>
                  <td
                    className={cn(
                      'border-border/60 text-foreground-muted max-w-[280px] truncate border-b px-2.5 py-1.5 text-[12.5px]',
                      getPriorityCellClass(3),
                    )}
                    title={entry.reason || ''}
                  >
                    {entry.reason || '—'}
                  </td>
                </tr>
              ))}
            </DenseDataTable>
          </FormSection>
        ) : null}
      </FormWorkspace>

      {/* Point adjustment dialog (AppDialog) */}
      {pointAdjustOpen && canAdjustPoints ? (
        <AppDialog
          open={pointAdjustOpen}
          onOpenChange={setPointAdjustOpen}
          title="Sửa điểm khách hàng"
          description={`Số dư hiện tại: ${customerPoints.toLocaleString('vi-VN')} điểm`}
          icon={
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <History size={18} />
            </div>
          }
          maxWidth="md"
          footer={
            <>
              <button
                type="button"
                onClick={() => setPointAdjustOpen(false)}
                className={uiButtonSecondaryClass}
              >
                Hủy
              </button>
              <button
                type="submit"
                form="point-adjust-form"
                disabled={!canSubmitPointAdjustment}
                className={uiButtonPrimaryClass}
              >
                {adjustPointsMutation.isPending ? 'Đang lưu...' : 'Lưu điều chỉnh'}
              </button>
            </>
          }
        >
          <form id="point-adjust-form" onSubmit={submitPointAdjustment} className="space-y-4">
            <FormField
              label="Số điểm cộng/trừ"
              required
              hint="Nhập số dương để cộng điểm hoặc số âm để trừ điểm"
            >
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  value={pointDelta}
                  onChange={(event) => setPointDelta(event.target.value)}
                  placeholder="VD: 100 hoặc -50"
                  className={cn(uiInputClass, 'pr-20 tabular-nums')}
                  autoFocus
                />
                <div className="text-foreground-muted pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1">
                  {parsedPointDelta < 0 ? (
                    <MinusCircle size={14} className="text-rose-500" />
                  ) : (
                    <PlusCircle size={14} className="text-emerald-600" />
                  )}
                  <span className="text-[11.5px]">điểm</span>
                </div>
              </div>
            </FormField>

            <FormField label="Lý do">
              <textarea
                value={pointReason}
                onChange={(event) => setPointReason(event.target.value)}
                rows={3}
                placeholder="VD: Chuyển điểm từ nền tảng cũ"
                className={uiTextareaClass}
              />
            </FormField>
          </form>
        </AppDialog>
      ) : null}

      {editOpen ? (
        <CustomerFormModal
          isOpen={editOpen}
          onClose={() => setEditOpen(false)}
          initialData={customer}
        />
      ) : null}

      {petFormOpen ? (
        <PetFormModal
          isOpen={petFormOpen}
          onClose={() => setPetFormOpen(false)}
          customerId={customer.id}
          customerName={customer.fullName}
          customerPhone={customer.phone}
        />
      ) : null}
    </div>
  );
}
