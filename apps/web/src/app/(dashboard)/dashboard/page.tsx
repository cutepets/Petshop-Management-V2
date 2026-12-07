'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  CircleDollarSign,
  ClipboardList,
  Package,
  PawPrint,
  ReceiptText,
  RefreshCw,
  Scissors,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { reportsApi, type ReportsOverview } from '@/lib/api/reports.api';
import { cn } from '@/lib/utils';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useAuthStore } from '@/stores/auth.store';
import { FormSection, uiButtonSecondaryClass, uiSelectClass } from '@/components/ui/form-layout';

const DashboardRevenueChart = dynamic(
  () =>
    import('./_components/dashboard-revenue-chart').then((mod) => ({
      default: mod.DashboardRevenueChart,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="border-border bg-background-tertiary/60 h-full w-full animate-pulse rounded-xl border" />
    ),
  },
);

type RangePreset = 'today' | 'week' | 'month' | 'year' | 'custom';

type RangeOption = {
  value: RangePreset;
  label: string;
};

const RANGE_OPTIONS: RangeOption[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'week', label: 'Tuần này' },
  { value: 'month', label: 'Tháng này' },
  { value: 'year', label: 'Năm nay' },
  { value: 'custom', label: 'Tùy chọn' },
];

const pad = (value: number) => String(value).padStart(2, '0');

function toDateInput(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getPresetRange(preset: RangePreset) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (preset === 'today') {
    return { dateFrom: toDateInput(today), dateTo: toDateInput(today) };
  }

  if (preset === 'week') {
    const day = today.getDay() || 7;
    const start = new Date(today);
    start.setDate(today.getDate() - day + 1);
    return { dateFrom: toDateInput(start), dateTo: toDateInput(today) };
  }

  if (preset === 'year') {
    return {
      dateFrom: toDateInput(new Date(today.getFullYear(), 0, 1)),
      dateTo: toDateInput(today),
    };
  }

  return {
    dateFrom: toDateInput(new Date(today.getFullYear(), today.getMonth(), 1)),
    dateTo: toDateInput(today),
  };
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('vi-VN').format(value);
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(value));
}

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tone: 'primary' | 'blue' | 'emerald' | 'amber' | 'rose';
}) {
  const tones = {
    primary: 'bg-primary-500/12 text-primary-600 dark:text-primary-400',
    blue: 'bg-blue-500/12 text-blue-600 dark:text-blue-400',
    emerald: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
    rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
  };

  return (
    <div className="border-border bg-background-secondary min-w-0 rounded-xl border p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
            {label}
          </p>
          <p className="text-foreground-base mt-1.5 truncate text-lg font-bold tabular-nums sm:text-xl">
            {value}
          </p>
        </div>
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
            tones[tone],
          )}
        >
          <Icon size={18} />
        </div>
      </div>
      <p className="text-foreground-muted mt-2 truncate text-[11.5px] font-medium">{hint}</p>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border bg-background-base min-w-0 rounded-lg border px-3 py-2.5">
      <p className="text-foreground-muted truncate text-[10.5px] font-semibold uppercase tracking-wider">
        {label}
      </p>
      <p className="text-foreground-base mt-1 truncate text-[15px] font-bold tabular-nums">
        {value}
      </p>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="border-border bg-background-base/50 text-foreground-muted flex min-h-28 items-center justify-center rounded-lg border border-dashed px-3 text-center text-[13px]">
      {message}
    </div>
  );
}

export default function DashboardPage() {
  const { roleCode, hasPermission, isLoading: isAuthLoading } = useAuthorization();
  const allowedBranches = useAuthStore((state) => state.allowedBranches);
  const activeBranchId = useAuthStore((state) => state.activeBranchId);
  const canUseAllBranches =
    roleCode === 'SUPER_ADMIN' || roleCode === 'ADMIN' || hasPermission('branch.access.all');
  const [rangePreset, setRangePreset] = useState<RangePreset>('month');
  const presetRange = useMemo(
    () => getPresetRange(rangePreset === 'custom' ? 'month' : rangePreset),
    [rangePreset],
  );
  const [customRange, setCustomRange] = useState(presetRange);
  const [branchId, setBranchId] = useState(canUseAllBranches ? 'all' : (activeBranchId ?? ''));
  const effectiveRange = rangePreset === 'custom' ? customRange : presetRange;
  const selectedBranchId =
    canUseAllBranches && branchId === 'all' ? undefined : branchId || activeBranchId || undefined;

  useEffect(() => {
    if (rangePreset !== 'custom') {
      setCustomRange(presetRange);
    }
  }, [presetRange, rangePreset]);

  useEffect(() => {
    if (canUseAllBranches) {
      setBranchId((current) => current || 'all');
      return;
    }

    if (!branchId || !allowedBranches.some((branch) => branch.id === branchId)) {
      setBranchId(activeBranchId ?? allowedBranches[0]?.id ?? '');
    }
  }, [activeBranchId, allowedBranches, branchId, canUseAllBranches]);

  const overviewQuery = useQuery({
    queryKey: [
      'reports',
      'overview',
      selectedBranchId ?? 'all',
      effectiveRange.dateFrom,
      effectiveRange.dateTo,
    ],
    queryFn: () =>
      reportsApi.getOverview({
        dateFrom: effectiveRange.dateFrom,
        dateTo: effectiveRange.dateTo,
        branchId: selectedBranchId,
      }),
    enabled: !isAuthLoading,
    staleTime: 60_000,
  });

  const overview = overviewQuery.data;
  const chartData = useMemo(
    () =>
      (overview?.revenueSeries ?? []).map((point) => ({
        label: formatShortDate(point.date),
        revenue: point.revenue,
      })),
    [overview?.revenueSeries],
  );
  const isStaffView = overview?.scope.role === 'STAFF';
  const kpis = buildKpis(overview, isStaffView);

  return (
    <div className="animate-fade-in mx-auto flex w-full min-w-0 max-w-[2400px] flex-col gap-3 px-3 py-3 sm:px-5 sm:py-4">
      {/* Compact Plan A Filter Toolbar */}
      <div className="border-border bg-background-secondary/95 backdrop-blur-xs sticky top-0 z-20 -mx-3 border-b px-3 py-2 sm:-mx-5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setRangePreset(option.value)}
                className={cn(
                  'h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[12.5px] font-semibold transition-colors',
                  rangePreset === option.value
                    ? 'bg-primary-600 shadow-xs text-white'
                    : 'text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canUseAllBranches || allowedBranches.length > 1 ? (
              <select
                value={canUseAllBranches ? branchId : (selectedBranchId ?? '')}
                onChange={(event) => setBranchId(event.target.value)}
                className={cn(uiSelectClass, 'h-8 w-auto min-w-[150px] text-[12.5px] font-medium')}
              >
                {canUseAllBranches ? <option value="all">Tất cả chi nhánh</option> : null}
                {allowedBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            ) : null}

            {rangePreset === 'custom' ? (
              <div className="border-input-border bg-input flex h-8 items-center gap-1.5 rounded-lg border px-2.5">
                <CalendarDays
                  size={14}
                  className="text-primary-600 dark:text-primary-400 shrink-0"
                />
                <input
                  type="date"
                  value={customRange.dateFrom}
                  max={customRange.dateTo}
                  onChange={(event) =>
                    setCustomRange((current) => ({ ...current, dateFrom: event.target.value }))
                  }
                  className="text-foreground-base w-[116px] bg-transparent text-[12.5px] font-medium outline-none"
                />
                <span className="text-foreground-muted">-</span>
                <input
                  type="date"
                  value={customRange.dateTo}
                  min={customRange.dateFrom}
                  max={toDateInput(new Date())}
                  onChange={(event) =>
                    setCustomRange((current) => ({ ...current, dateTo: event.target.value }))
                  }
                  className="text-foreground-base w-[116px] bg-transparent text-[12.5px] font-medium outline-none"
                />
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => overviewQuery.refetch()}
              className={cn(uiButtonSecondaryClass, 'h-8 px-3 text-[12.5px]')}
            >
              <RefreshCw size={14} className={cn(overviewQuery.isFetching && 'animate-spin')} />
              <span>{overviewQuery.isFetching ? 'Đang tải' : 'Làm mới'}</span>
            </button>
          </div>
        </div>
      </div>

      {overviewQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="border-border bg-background-secondary h-[108px] animate-pulse rounded-xl border"
            />
          ))}
        </div>
      ) : overviewQuery.isError ? (
        <FormSection title="Không tải được tổng quan" icon={<AlertTriangle size={15} />}>
          <p className="text-foreground-secondary text-[13px]">
            Vui lòng kiểm tra quyền truy cập hoặc thử làm mới lại.
          </p>
        </FormSection>
      ) : overview ? (
        <>
          {/* KPI Strip: 2 cols on mobile, 3 on tablet, 5 on desktop */}
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
            {kpis.map((kpi) => (
              <KpiCard key={kpi.label} {...kpi} />
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
            <FormSection
              title="Doanh thu theo thời gian"
              icon={<TrendingUp size={15} />}
              className="xl:col-span-2"
            >
              <div className="h-[300px] sm:h-[320px]">
                {chartData.length > 0 ? (
                  <DashboardRevenueChart data={chartData} />
                ) : (
                  <EmptyState message="Chưa có doanh thu trong khoảng thời gian này" />
                )}
              </div>
            </FormSection>

            <FormSection title="Cần xử lý ngay" icon={<AlertTriangle size={15} />}>
              <div className="space-y-2">
                {overview.workQueue.length > 0 ? (
                  overview.workQueue.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="border-border bg-background-base hover:border-primary-500/40 hover:bg-primary-500/5 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors"
                    >
                      <span className="text-foreground-base truncate text-[13px] font-semibold">
                        {item.label}
                      </span>
                      <span className="bg-primary-500/12 text-primary-700 dark:text-primary-400 shrink-0 rounded-md px-2 py-0.5 text-[12.5px] font-bold tabular-nums">
                        {formatNumber(item.value)}
                      </span>
                    </Link>
                  ))
                ) : (
                  <EmptyState message="Không có cảnh báo cần xử lý" />
                )}
              </div>
            </FormSection>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <FormSection title="Bán hàng / POS" icon={<ReceiptText size={15} />}>
              <div className="grid grid-cols-2 gap-2">
                <MiniStat label="Đơn hàng" value={formatNumber(overview.kpis.orderCount)} />
                <MiniStat label="TB đơn" value={formatCurrency(overview.kpis.avgOrderValue)} />
              </div>
              <TopProductsList overview={overview} />
            </FormSection>

            <FormSection title="Spa & Hotel" icon={<Scissors size={15} />}>
              <div className="grid grid-cols-2 gap-2">
                <MiniStat label="Spa chờ" value={formatNumber(overview.services.pendingGrooming)} />
                <MiniStat
                  label="Đang làm"
                  value={formatNumber(overview.services.inProgressGrooming)}
                />
                <MiniStat
                  label="Hotel lưu trú"
                  value={formatNumber(overview.services.activeHotelStays)}
                />
                <MiniStat
                  label="Hotel đặt trước"
                  value={formatNumber(overview.services.bookedHotelStays)}
                />
              </div>
              {overview.services.revenue ? (
                <p className="border-primary-500/20 bg-primary-500/8 text-primary-700 dark:text-primary-400 mt-3 rounded-lg border px-3 py-2 text-[12.5px] font-semibold tabular-nums">
                  Doanh thu dịch vụ: {formatCurrency(overview.services.revenue.totalRevenue)}
                </p>
              ) : null}
            </FormSection>

            <FormSection title="Khách hàng" icon={<Users size={15} />}>
              <div className="grid grid-cols-2 gap-2">
                <MiniStat label="Khách mới" value={formatNumber(overview.customers.newCustomers)} />
                <MiniStat
                  label="Top khách"
                  value={formatNumber(overview.customers.topCustomers.length)}
                />
              </div>
              <TopCustomersList overview={overview} />
            </FormSection>

            <FormSection title="Kho & mua hàng" icon={<Package size={15} />}>
              <div className="grid grid-cols-2 gap-2">
                <MiniStat label="Sắp thiếu" value={formatNumber(overview.inventory.totalItems)} />
                <MiniStat
                  label="Hết hàng"
                  value={formatNumber(overview.inventory.outOfStockCount)}
                />
              </div>
              {overview.purchase ? (
                <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[12.5px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  Nợ NCC: {formatCurrency(overview.purchase.totalDebt)}
                </p>
              ) : (
                <p className="text-foreground-muted mt-3 text-[12.5px]">
                  Ẩn dữ liệu mua hàng theo quyền truy cập.
                </p>
              )}
            </FormSection>
          </div>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
            <FormSection title="Top sản phẩm / dịch vụ" icon={<Package size={15} />}>
              <TopProductsList overview={overview} expanded />
            </FormSection>

            <FormSection title="Top khách hàng" icon={<Users size={15} />}>
              <TopCustomersList overview={overview} expanded />
            </FormSection>

            {overview.cashbook ? (
              <FormSection title="Sổ quỹ gần nhất" icon={<Wallet size={15} />}>
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <MiniStat label="Thu" value={formatCurrency(overview.cashbook.totalIncome)} />
                  <MiniStat label="Chi" value={formatCurrency(overview.cashbook.totalExpense)} />
                </div>
                <CompactTransactions overview={overview} />
              </FormSection>
            ) : (
              <FormSection
                title={isStaffView ? 'Việc của tôi' : 'Tóm tắt công nợ'}
                icon={isStaffView ? <ClipboardList size={15} /> : <CircleDollarSign size={15} />}
              >
                {isStaffView ? (
                  <div className="space-y-2.5">
                    <MiniStat
                      label="Việc vận hành"
                      value={formatNumber(overview.kpis.serviceOpenCount)}
                    />
                    <MiniStat
                      label="Cảnh báo chi nhánh"
                      value={formatNumber(overview.kpis.alertCount)}
                    />
                    <p className="text-foreground-muted text-[12.5px]">
                      Dashboard nhân viên đang giới hạn dữ liệu nhạy cảm, tập trung vào việc cần xử
                      lý trong chi nhánh.
                    </p>
                  </div>
                ) : overview.debt ? (
                  <div className="grid grid-cols-2 gap-2">
                    <MiniStat
                      label="Nợ khách"
                      value={formatCurrency(overview.debt.totalCustomerDebt)}
                    />
                    <MiniStat
                      label="Nợ NCC"
                      value={formatCurrency(overview.debt.totalSupplierDebt)}
                    />
                    <MiniStat label="KH nợ" value={formatNumber(overview.debt.customersWithDebt)} />
                    <MiniStat
                      label="NCC nợ"
                      value={formatNumber(overview.debt.suppliersWithDebt)}
                    />
                  </div>
                ) : (
                  <EmptyState message="Không có quyền xem dữ liệu tài chính" />
                )}
              </FormSection>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

function buildKpis(overview: ReportsOverview | undefined, isStaffView: boolean) {
  return [
    {
      label: isStaffView ? 'Đơn trong chi nhánh' : 'Doanh thu kỳ này',
      value: isStaffView
        ? formatNumber(overview?.kpis.orderCount ?? 0)
        : formatCurrency(overview?.kpis.revenue ?? 0),
      hint: isStaffView
        ? 'Theo phạm vi chi nhánh được phép'
        : `${formatNumber(overview?.kpis.orderCount ?? 0)} đơn đã thanh toán`,
      icon: isStaffView ? ReceiptText : CircleDollarSign,
      tone: 'primary' as const,
    },
    {
      label: 'Đơn hàng',
      value: formatNumber(overview?.kpis.orderCount ?? 0),
      hint: `Trung bình ${formatCurrency(overview?.kpis.avgOrderValue ?? 0)}/đơn`,
      icon: ReceiptText,
      tone: 'blue' as const,
    },
    {
      label: 'Khách mới',
      value: formatNumber(overview?.kpis.newCustomers ?? 0),
      hint: 'Khách phát sinh trong kỳ lọc',
      icon: Users,
      tone: 'emerald' as const,
    },
    {
      label: 'Dịch vụ đang xử lý',
      value: formatNumber(overview?.kpis.serviceOpenCount ?? 0),
      hint: 'Spa đang chờ/làm và Hotel lưu trú',
      icon: PawPrint,
      tone: 'amber' as const,
    },
    {
      label: 'Cảnh báo vận hành',
      value: formatNumber(overview?.kpis.alertCount ?? 0),
      hint: 'Tồn kho, dịch vụ, công nợ cần theo dõi',
      icon: AlertTriangle,
      tone: 'rose' as const,
    },
  ];
}

function TopProductsList({
  overview,
  expanded = false,
}: {
  overview: ReportsOverview;
  expanded?: boolean;
}) {
  const products = overview.sales?.topProducts?.slice(0, expanded ? 5 : 3) ?? [];
  if (!products.length) {
    return (
      <div className="mt-2.5">
        <EmptyState message="Chưa có dữ liệu sản phẩm" />
      </div>
    );
  }

  return (
    <div className="mt-2.5 space-y-2">
      {products.map((item, index) => (
        <div
          key={item.product?.id ?? index}
          className="border-border bg-background-base flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2"
        >
          <div className="min-w-0">
            <p className="text-foreground-base truncate text-[13px] font-semibold">
              #{index + 1} {item.product?.name ?? 'Sản phẩm đã xóa'}
            </p>
            <p className="text-foreground-muted truncate text-[11.5px]">
              {item.product?.sku ?? 'N/A'} • {formatNumber(item.totalQuantity)} lượt
            </p>
          </div>
          <p className="text-primary-600 dark:text-primary-400 shrink-0 text-[13px] font-bold tabular-nums">
            {formatCurrency(item.totalRevenue)}
          </p>
        </div>
      ))}
    </div>
  );
}

function TopCustomersList({
  overview,
  expanded = false,
}: {
  overview: ReportsOverview;
  expanded?: boolean;
}) {
  const customers = overview.customers.topCustomers.slice(0, expanded ? 5 : 3);
  if (!customers.length) {
    return (
      <div className="mt-2.5">
        <EmptyState message="Chưa có dữ liệu khách hàng" />
      </div>
    );
  }

  return (
    <div className="mt-2.5 space-y-2">
      {customers.map((item, index) => (
        <div
          key={item.customer?.id ?? index}
          className="border-border bg-background-base flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2"
        >
          <div className="min-w-0">
            <p className="text-foreground-base truncate text-[13px] font-semibold">
              #{index + 1} {item.customer?.fullName ?? 'Khách lẻ / đã xóa'}
            </p>
            <p className="text-foreground-muted truncate text-[11.5px]">
              {item.customer?.customerCode ?? 'KH'} • {formatNumber(item.orderCount)} đơn
            </p>
          </div>
          <p className="text-primary-600 dark:text-primary-400 shrink-0 text-[13px] font-bold tabular-nums">
            {formatCurrency(item.totalSpent)}
          </p>
        </div>
      ))}
    </div>
  );
}

function CompactTransactions({ overview }: { overview: ReportsOverview }) {
  const transactions = overview.cashbook?.transactions?.slice(0, 5) ?? [];
  if (!transactions.length) return <EmptyState message="Chưa có giao dịch sổ quỹ" />;

  return (
    <div className="space-y-2">
      {transactions.map((transaction) => (
        <div
          key={transaction.id}
          className="border-border bg-background-base rounded-lg border px-3 py-2"
        >
          <div className="flex items-center justify-between gap-2.5">
            <p className="text-foreground-base truncate text-[13px] font-semibold">
              {transaction.description}
            </p>
            <p
              className={cn(
                'shrink-0 text-[13px] font-bold tabular-nums',
                transaction.type === 'INCOME'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400',
              )}
            >
              {transaction.type === 'INCOME' ? '+' : '-'}
              {formatCurrency(transaction.amount)}
            </p>
          </div>
          <p className="text-foreground-muted mt-0.5 text-[11.5px]">
            {transaction.voucherNumber} • {formatShortDate(transaction.date)}
          </p>
        </div>
      ))}
    </div>
  );
}
