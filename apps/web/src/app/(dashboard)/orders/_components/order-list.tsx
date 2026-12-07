'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CircleDashed,
  CopyPlus,
  Download,
  ExternalLink,
  Monitor,
  PackageCheck,
  PackageMinus,
  PieChart,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useDataListCore, useDataListSelection } from '@petshop/ui/data-list';
import { orderApi } from '@/lib/api/order.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { getPaymentMethodColorClasses } from '@/lib/payment-methods';
import { cn, formatCurrency, formatDateTime } from '@/lib/utils';
import { OrderStatusBadge } from './order/order-badges';
import { buildOrderPaymentBadges as buildSharedOrderPaymentBadges } from './order/order-payment-display';
import { useAuthorization } from '@/hooks/useAuthorization';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  ColumnConfigButton,
  DataListPage,
  DenseBulkBar,
  DenseDataTable,
  DenseStickyCheckboxCell,
  DenseStickyLeftCell,
  DenseStickyRightCell,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterChip,
  FilterSelectChip,
  StickyTableFooter,
  getDenseRowClass,
  getPriorityCellClass,
  toolbarIconButtonClass,
  toolbarPrimaryButtonClass,
  type DenseColumnDef,
} from '@/components/ui/dense-data-table';

// ── Types & Constants ────────────────────────────────────────────────────────

type DisplayColumnId =
  | 'code'
  | 'customer'
  | 'customerPhone'
  | 'items'
  | 'discount'
  | 'shippingFee'
  | 'total'
  | 'customerPaid'
  | 'payment'
  | 'status'
  | 'orderStatus'
  | 'stockStatus'
  | 'linkedCodes'
  | 'note'
  | 'branch'
  | 'creator'
  | 'created'
  | 'updated';

type PinFilterId = 'paymentStatus' | 'orderStatus';
type DatePreset = '' | 'today' | '7d' | '30d' | 'month';

const STATUS_TABS: PageTabItem[] = [
  { id: '', label: 'Tất cả' },
  { id: 'PENDING', label: 'Chờ duyệt' },
  { id: 'CONFIRMED', label: 'Đặt hàng' },
  { id: 'PROCESSING', label: 'Đang xử lý' },
  { id: 'COMPLETED', label: 'Hoàn thành' },
  { id: 'CANCELLED', label: 'Đã hủy' },
  { id: 'REFUNDED', label: 'Đã hoàn tiền' },
];

const PAYMENT_STATUS_OPTIONS = [
  { value: '', label: 'Thanh toán: Tất cả' },
  { value: 'UNPAID', label: 'Chưa thanh toán' },
  { value: 'PARTIAL', label: 'Thanh toán 1 phần' },
  { value: 'PAID', label: 'Đã thanh toán đủ' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'REFUNDED', label: 'Đã hoàn tiền' },
];

const DATE_PRESET_OPTIONS = [
  { value: '', label: 'Thời gian: Tất cả' },
  { value: 'today', label: 'Hôm nay' },
  { value: '7d', label: '7 ngày qua' },
  { value: '30d', label: '30 ngày qua' },
  { value: 'month', label: 'Tháng này' },
];

const INITIAL_VISIBLE_COLUMNS: DisplayColumnId[] = [
  'code',
  'customer',
  'items',
  'total',
  'customerPaid',
  'payment',
  'status',
  'orderStatus',
  'stockStatus',
  'created',
  'branch',
  'creator',
];

const COLUMN_OPTIONS: Array<DenseColumnDef<DisplayColumnId>> = [
  {
    id: 'code',
    label: 'Mã đơn',
    width: 'w-[126px]',
    minWidth: 'min-w-[120px]',
    priority: 1,
    sticky: 'left',
  },
  { id: 'customer', label: 'Khách hàng', minWidth: 'min-w-[155px]', priority: 1 },
  { id: 'customerPhone', label: 'SĐT', width: 'w-[116px]', priority: 4 },
  { id: 'items', label: 'SL', width: 'w-[68px]', align: 'center', priority: 3 },
  { id: 'discount', label: 'Chiết khấu', width: 'w-[104px]', align: 'right', priority: 4 },
  { id: 'shippingFee', label: 'Phí ship', width: 'w-[96px]', align: 'right', priority: 4 },
  { id: 'total', label: 'Tổng tiền', width: 'w-[118px]', align: 'right', priority: 1 },
  { id: 'customerPaid', label: 'Đã thu', width: 'w-[114px]', align: 'right', priority: 2 },
  { id: 'payment', label: 'Hình thức TT', minWidth: 'min-w-[120px]', priority: 2 },
  { id: 'status', label: 'TT', width: 'w-[56px]', align: 'center', priority: 2 },
  { id: 'orderStatus', label: 'Trạng thái', width: 'w-[124px]', align: 'center', priority: 1 },
  { id: 'stockStatus', label: 'Kho', width: 'w-[56px]', align: 'center', priority: 3 },
  { id: 'linkedCodes', label: 'Mã liên kết', minWidth: 'min-w-[160px]', priority: 4 },
  { id: 'note', label: 'Ghi chú', minWidth: 'min-w-[145px]', priority: 4 },
  { id: 'branch', label: 'Chi nhánh', width: 'w-[120px]', priority: 4 },
  { id: 'creator', label: 'Nhân viên', width: 'w-[120px]', priority: 4 },
  { id: 'created', label: 'Ngày tạo', width: 'w-[134px]', priority: 3 },
  { id: 'updated', label: 'Cập nhật', width: 'w-[134px]', priority: 4 },
];

const LOCKED_COLUMNS = new Set<DisplayColumnId>(['code']);

function resolveDateRange(preset: DatePreset): { dateFrom?: string; dateTo?: string } {
  if (!preset) return {};
  const now = new Date();
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let start: Date;

  if (preset === 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  } else if (preset === '7d') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
  } else if (preset === '30d') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  }

  return {
    dateFrom: start.toISOString(),
    dateTo: endOfDay.toISOString(),
  };
}

function getPaymentMethodLabel(value?: string | null) {
  switch (`${value ?? ''}`.trim().toUpperCase()) {
    case 'CASH':
      return 'Tiền mặt';
    case 'BANK':
      return 'Chuyển khoản';
    case 'CARD':
      return 'Thẻ';
    case 'EWALLET':
      return 'Ví điện tử';
    case 'MIXED':
      return 'Kết hợp';
    case 'ORDER_CREDIT':
      return 'Công nợ';
    default:
      return value?.trim() || '—';
  }
}

function getOrderPaymentColorClasses(method?: string | null) {
  switch (`${method ?? ''}`.trim().toUpperCase()) {
    case 'BANK':
      return { text: getPaymentMethodColorClasses('BANK').text };
    case 'CARD':
      return { text: getPaymentMethodColorClasses('CARD').text };
    case 'EWALLET':
      return { text: getPaymentMethodColorClasses('EWALLET').text };
    case 'CASH':
      return { text: getPaymentMethodColorClasses('CASH').text };
    case 'MIXED':
      return { text: 'text-amber-600 dark:text-amber-400' };
    case 'ORDER_CREDIT':
      return { text: 'text-foreground-muted' };
    default:
      return { text: 'text-foreground-secondary' };
  }
}

function getOrderPaymentBadges(order: any) {
  const sharedPaymentBadges = buildSharedOrderPaymentBadges(order);
  if (sharedPaymentBadges.length > 0) return sharedPaymentBadges;
  const paymentBadges = Array.isArray(order?.payments)
    ? Array.from(
        new Map(
          order.payments
            .map((payment: any) => {
              const method = String(payment?.method ?? '')
                .trim()
                .toUpperCase();
              const paymentAccountLabel = String(payment?.paymentAccountLabel ?? '').trim();
              const label = paymentAccountLabel || getPaymentMethodLabel(method);
              if (!label || label === '—') return null;

              return [`${method}:${label}`, { label, method }];
            })
            .filter(Boolean) as Array<[string, { label: string; method: string }]>,
        ).values(),
      )
    : [];

  if (paymentBadges.length > 0) {
    return paymentBadges;
  }

  const legacyPaymentMethod = String(order?.paymentMethod ?? '').trim();
  if (legacyPaymentMethod) {
    return [{ label: getPaymentMethodLabel(legacyPaymentMethod), method: legacyPaymentMethod }];
  }

  return [];
}

// ── Component ────────────────────────────────────────────────────────────────

export function OrderList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isSuperAdmin } = useAuthorization();
  const searchParams = useSearchParams();
  const urlProductId = searchParams.get('productId') ?? '';
  const urlStaffId = searchParams.get('staffId') ?? '';

  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((column) => column.id),
    initialVisibleColumns: INITIAL_VISIBLE_COLUMNS,
    initialTopFilterVisibility: { paymentStatus: true, orderStatus: false },
    storageKey: 'petshop:orderList:config_v2',
  });

  const { orderedVisibleColumns, visibleColumns, columnOrder } = dataListState;

  const dateRange = useMemo(() => resolveDateRange(datePreset), [datePreset]);

  // ── Queries ────────────────────────────────────────────────────────────────
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: [
      'orders',
      search,
      paymentStatus,
      orderStatus,
      datePreset,
      page,
      pageSize,
      urlProductId,
      urlStaffId,
    ],
    queryFn: () =>
      orderApi.list({
        search: search.trim() || undefined,
        paymentStatus: paymentStatus || undefined,
        status: orderStatus || undefined,
        productId: urlProductId || undefined,
        staffId: urlStaffId || undefined,
        dateFrom: dateRange.dateFrom,
        dateTo: dateRange.dateTo,
        page,
        limit: pageSize,
      }),
  });

  const rawOrders = useMemo(() => (data as any)?.data ?? [], [data]);
  const total = Number((data as any)?.total ?? 0);
  const totalPages = Math.max(1, Number((data as any)?.totalPages ?? 1));

  const visibleRowIds = useMemo(() => rawOrders.map((o: any) => `o:${o.id}`), [rawOrders]);

  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleRowIds);

  const selectedOrderIds = useMemo(
    () => Array.from(selectedRowIds).map((id) => id.replace('o:', '')),
    [selectedRowIds],
  );

  // Quick monetary totals for current page (MISA sticky summary bar)
  const pageSummary = useMemo(() => {
    const targetRows =
      selectedOrderIds.length > 0
        ? rawOrders.filter((o: any) => selectedOrderIds.includes(o.id))
        : rawOrders;
    return targetRows.reduce(
      (acc: { total: number; paid: number }, order: any) => {
        acc.total += Number(order.total || 0);
        acc.paid += Number(order.paidAmount || 0);
        return acc;
      },
      { total: 0, paid: 0 },
    );
  }, [rawOrders, selectedOrderIds]);

  // Ensure sticky-left 'code' column stays first among active columns
  const activeColumns = useMemo(() => {
    const colMap = new Map(COLUMN_OPTIONS.map((c) => [c.id, c]));
    const list: DenseColumnDef<DisplayColumnId>[] = [];
    const codeCol = colMap.get('code');
    if (codeCol) list.push(codeCol);
    for (const id of orderedVisibleColumns) {
      if (id === 'code') continue;
      const col = colMap.get(id);
      if (col) list.push(col);
    }
    return list;
  }, [orderedVisibleColumns]);

  // ── Mutations ──────────────────────────────────────────────────────────────
  const { mutate: exportOrders, isPending: isExporting } = useMutation({
    mutationFn: async (onlySelected: boolean) => {
      const targetOrders =
        onlySelected && selectedOrderIds.length > 0
          ? rawOrders.filter((o: any) => selectedOrderIds.includes(o.id))
          : rawOrders;
      if (targetOrders.length === 0) {
        throw new Error('Không có đơn hàng để xuất Excel');
      }
      const { exportOrdersToExcel } = await import('@/lib/order-export');
      const exportData = targetOrders.map((o: any) => ({
        orderNumber: o.orderNumber,
        createdAt: o.createdAt,
        customerName: o.customer?.name || o.customer?.fullName || 'Khách lẻ',
        customerPhone: o.customer?.phone,
        branchName: o.branch?.name,
        staffName: o.staff?.fullName || o.staff?.name,
        status: o.status,
        paymentStatus: o.paymentStatus,
        subtotal: o.subtotal,
        discount: o.discount,
        total: o.total,
        paidAmount: o.paidAmount,
        remainingAmount: o.remainingAmount,
        notes: o.notes,
        itemCount: o.items?.length || 0,
        stockExportedAt: o.stockExportedAt,
        settledAt: o.settledAt,
      }));
      await exportOrdersToExcel(exportData);
      return targetOrders.length;
    },
    onSuccess: (count) => toast.success(`Đã xuất Excel ${count} đơn hàng`),
    onError: (err: any) => toast.error(err?.message || 'Lỗi khi xuất Excel'),
  });

  const bulkDeleteOrdersMutation = useMutation({
    mutationFn: (ids: string[]) => orderApi.bulkDelete(ids),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0)
        toast.success(`Đã xóa ${result.deletedIds.length} đơn hàng`);
      if (result.blocked.length > 0) toast.error(`${result.blocked.length} đơn hàng không thể xóa`);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      clearSelection();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xóa các đơn hàng đã chọn');
    },
  });

  const canDeleteOrders = isSuperAdmin();
  const hasActiveFilters = Boolean(
    search || paymentStatus || orderStatus || datePreset || urlProductId || urlStaffId,
  );

  const clearFilters = () => {
    setPaymentStatus('');
    setOrderStatus('');
    setDatePreset('');
    setSearch('');
    setPage(1);
    if (urlProductId || urlStaffId) {
      router.replace('/orders');
    }
  };

  const handleResetColumns = () => {
    try {
      window.localStorage.removeItem('petshop:orderList:config_v2');
    } catch {
      // ignore storage errors
    }
    const defaultVisible = new Set<DisplayColumnId>(INITIAL_VISIBLE_COLUMNS);
    COLUMN_OPTIONS.forEach((col) => {
      const shouldShow = defaultVisible.has(col.id);
      if (visibleColumns.has(col.id) !== shouldShow) {
        dataListState.toggleColumn(col.id);
      }
    });
  };

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + rawOrders.length);

  // ── Render Cell Helper ─────────────────────────────────────────────────────
  const renderCellContent = (o: any, columnId: DisplayColumnId) => {
    switch (columnId) {
      case 'customer':
        return (
          <div className="min-w-0">
            <div className="text-foreground-base truncate text-[13px] font-medium">
              {o.customer?.name || o.customer?.fullName || 'Khách lẻ'}
            </div>
            {o.customer?.phone ? (
              <div className="text-foreground-muted truncate text-[11px] xl:hidden">
                {o.customer.phone}
              </div>
            ) : null}
          </div>
        );
      case 'customerPhone':
        return (
          <span className="text-foreground-secondary text-[12.5px] tabular-nums">
            {o.customer?.phone || '—'}
          </span>
        );
      case 'items':
        return (
          <span className="bg-background-tertiary text-foreground-secondary inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-medium tabular-nums">
            <ShoppingBag size={10} className="text-foreground-muted" />
            {o.items?.length || 0}
          </span>
        );
      case 'discount':
        return (
          <span className="text-foreground-secondary text-[12.5px] tabular-nums">
            {Number(o.discount || 0) > 0 ? formatCurrency(o.discount) : '—'}
          </span>
        );
      case 'shippingFee':
        return (
          <span className="text-foreground-secondary text-[12.5px] tabular-nums">
            {Number(o.shippingFee || 0) > 0 ? formatCurrency(o.shippingFee) : '—'}
          </span>
        );
      case 'total':
        return (
          <span className="text-foreground-base text-[13px] font-semibold tabular-nums">
            {formatCurrency(o.total || 0)}
          </span>
        );
      case 'customerPaid':
        return (
          <span className="text-foreground-secondary text-[12.5px] font-medium tabular-nums">
            {formatCurrency(o.paidAmount || 0)}
          </span>
        );
      case 'payment': {
        const badges = getOrderPaymentBadges(o);
        return (
          <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[12px]">
            {badges.length > 0 ? (
              badges.map((badge, idx) => (
                <span
                  key={`${badge.method}-${badge.label}-${idx}`}
                  className={cn('font-medium', getOrderPaymentColorClasses(badge.method).text)}
                  title={badge.label}
                >
                  {badge.label}
                  {idx < badges.length - 1 ? ',' : ''}
                </span>
              ))
            ) : (
              <span className="text-foreground-muted">—</span>
            )}
          </div>
        );
      }
      case 'status': {
        const title =
          o.paymentStatus === 'PAID'
            ? 'Đã thanh toán'
            : o.paymentStatus === 'PARTIAL'
              ? 'Thanh toán 1 phần'
              : o.paymentStatus === 'UNPAID'
                ? 'Chưa thanh toán'
                : o.paymentStatus === 'REFUNDED'
                  ? 'Đã hoàn tiền'
                  : o.paymentStatus || 'Chưa thanh toán';
        return (
          <div className="flex justify-center" title={title}>
            {o.paymentStatus === 'PAID' ? (
              <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
            ) : o.paymentStatus === 'PARTIAL' ? (
              <PieChart size={15} className="text-amber-500" />
            ) : o.paymentStatus === 'REFUNDED' ? (
              <RotateCcw size={15} className="text-foreground-muted" />
            ) : (
              <CircleDashed size={15} className="text-amber-500" />
            )}
          </div>
        );
      }
      case 'orderStatus':
        return <OrderStatusBadge status={o.status} />;
      case 'stockStatus':
        return (
          <div
            className="flex justify-center"
            title={o.stockExportedAt ? 'Đã xuất kho' : 'Chưa xuất kho'}
          >
            {o.stockExportedAt ? (
              <PackageCheck size={15} className="text-emerald-600 dark:text-emerald-400" />
            ) : (
              <PackageMinus size={15} className="text-foreground-muted/60" />
            )}
          </div>
        );
      case 'linkedCodes': {
        const hasAny =
          Boolean(o.transactions?.length) ||
          Boolean(o.groomingSessions?.length) ||
          Boolean(o.hotelStays?.length);
        if (!hasAny) return <span className="text-foreground-muted text-[12px]">—</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {o.transactions?.map((t: any, idx: number) => (
              <span
                key={`tx-${idx}`}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[10.5px] font-medium',
                  t.type === 'INCOME'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
                )}
              >
                {t.type === 'INCOME' ? 'PT' : 'PC'}: {t.voucherNumber}
              </span>
            ))}
            {o.groomingSessions?.map((s: any, idx: number) => (
              <span
                key={`gr-${idx}`}
                className="bg-primary-500/10 text-primary-700 dark:text-primary-300 rounded px-1.5 py-0.5 text-[10.5px] font-medium"
              >
                SPA: {s.sessionCode}
              </span>
            ))}
            {o.hotelStays?.map((h: any, idx: number) => (
              <span
                key={`ht-${idx}`}
                className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300"
              >
                HOTEL: {h.stayCode}
              </span>
            ))}
          </div>
        );
      }
      case 'note':
        return (
          <div
            className="text-foreground-secondary max-w-[200px] truncate text-[12px]"
            title={o.notes || ''}
          >
            {o.notes || '—'}
          </div>
        );
      case 'branch':
        return (
          <span className="text-foreground-secondary truncate text-[12.5px]">
            {o.branch?.name || '—'}
          </span>
        );
      case 'creator':
        return (
          <span className="text-foreground-secondary truncate text-[12.5px]">
            {o.staff?.fullName || o.staff?.name || '—'}
          </span>
        );
      case 'created':
        return (
          <span className="text-foreground-muted text-[12px] tabular-nums">
            {o.createdAt ? formatDateTime(o.createdAt) : '—'}
          </span>
        );
      case 'updated':
        return (
          <span className="text-foreground-muted text-[12px] tabular-nums">
            {o.updatedAt ? formatDateTime(o.updatedAt) : '—'}
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <DataListPage
      tabs={
        <PageTabs
          fluid
          sticky={false}
          tabs={STATUS_TABS.map((tab) =>
            tab.id === orderStatus && !isLoading ? { ...tab, badge: total } : tab,
          )}
          activeTab={orderStatus}
          onChange={(tabId) => {
            setOrderStatus(tabId);
            setPage(1);
            clearSelection();
          }}
          rightSlot={
            <Link
              href="/pos"
              className="border-primary-500/30 bg-primary-500/10 text-primary-700 hover:bg-primary-500/15 dark:text-primary-300 inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-semibold transition-colors"
            >
              <Monitor size={13} />
              Bán tại quầy (POS)
            </Link>
          }
        />
      }
      toolbar={
        <FilterBar
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Tìm mã đơn, tên KH, số điện thoại..."
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
          filters={
            <>
              <FilterSelectChip
                ariaLabel="Lọc trạng thái thanh toán"
                value={paymentStatus}
                onChange={(val) => {
                  setPaymentStatus(val);
                  setPage(1);
                }}
                options={PAYMENT_STATUS_OPTIONS}
              />
              <FilterSelectChip
                ariaLabel="Lọc theo thời gian"
                value={datePreset}
                onChange={(val) => {
                  setDatePreset(val as DatePreset);
                  setPage(1);
                }}
                options={DATE_PRESET_OPTIONS}
              />
              {urlProductId ? (
                <FilterChip
                  label="Đang lọc theo sản phẩm"
                  onRemove={() => {
                    const next = new URLSearchParams(searchParams.toString());
                    next.delete('productId');
                    router.replace(next.toString() ? `/orders?${next.toString()}` : '/orders');
                  }}
                />
              ) : null}
              {urlStaffId ? (
                <FilterChip
                  label="Đang lọc theo nhân viên"
                  onRemove={() => {
                    const next = new URLSearchParams(searchParams.toString());
                    next.delete('staffId');
                    router.replace(next.toString() ? `/orders?${next.toString()}` : '/orders');
                  }}
                />
              ) : null}
            </>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className={toolbarIconButtonClass}
                title="Làm mới danh sách"
              >
                <RefreshCw size={14} className={cn(isFetching && 'animate-spin')} />
                <span className="hidden lg:inline">Làm mới</span>
              </button>

              <ColumnConfigButton
                columns={COLUMN_OPTIONS}
                columnOrder={columnOrder}
                visibleColumns={visibleColumns}
                lockedColumnIds={LOCKED_COLUMNS}
                onToggle={(id) => dataListState.toggleColumn(id)}
                onReorder={(sourceId, targetId) => dataListState.reorderColumn(sourceId, targetId)}
                onReset={handleResetColumns}
              />

              <button
                type="button"
                onClick={() => exportOrders(false)}
                disabled={isExporting || rawOrders.length === 0}
                className={toolbarIconButtonClass}
                title="Xuất Excel danh sách hiện tại"
              >
                <Download size={14} />
                <span className="hidden md:inline">Xuất Excel</span>
              </button>
            </>
          }
          primaryAction={
            <button
              type="button"
              onClick={() => router.push('/orders/new')}
              className={toolbarPrimaryButtonClass}
            >
              <Plus size={14} />
              Tạo đơn
            </button>
          }
        />
      }
      bulkBar={
        <DenseBulkBar selectedCount={selectedRowIds.size} onClear={clearSelection}>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => exportOrders(true)}
            className="border-input-border bg-background-secondary text-foreground-base hover:bg-background-tertiary inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-semibold transition-colors disabled:opacity-50"
          >
            <Download size={12} />
            Xuất {selectedRowIds.size} đơn
          </button>
          {canDeleteOrders ? (
            <button
              type="button"
              disabled={bulkDeleteOrdersMutation.isPending}
              onClick={async () => {
                if (
                  await confirmDialog(
                    `Xóa vĩnh viễn ${selectedOrderIds.length} đơn hàng đã chọn và toàn bộ chứng từ liên quan?`,
                  )
                ) {
                  bulkDeleteOrdersMutation.mutate(selectedOrderIds);
                }
              }}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 text-[12px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-400"
            >
              <Trash2 size={12} />
              Xóa ({selectedOrderIds.length})
            </button>
          ) : null}
        </DenseBulkBar>
      }
    >
      <DenseDataTable
        columns={activeColumns}
        selectable
        allSelected={allVisibleSelected}
        onSelectAll={toggleSelectAllVisible}
        hasActionsColumn
        actionsLabel="Thao tác"
        actionsWidth="w-[78px]"
        isLoading={isLoading}
        isError={isError}
        isEmpty={!isLoading && !isError && rawOrders.length === 0}
        errorState={<ErrorState onRetry={() => refetch()} />}
        emptyState={
          <EmptyState
            icon={<ReceiptText size={18} strokeWidth={1.75} />}
            title={hasActiveFilters ? 'Không tìm thấy đơn hàng phù hợp' : 'Chưa có đơn hàng nào'}
            description={
              hasActiveFilters
                ? 'Thử điều chỉnh từ khóa tìm kiếm hoặc bỏ bớt điều kiện lọc.'
                : 'Bắt đầu tạo đơn hàng đầu tiên để quản lý doanh thu và xuất kho.'
            }
            action={
              hasActiveFilters ? (
                <button type="button" onClick={clearFilters} className={toolbarIconButtonClass}>
                  Xóa bộ lọc
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => router.push('/orders/new')}
                  className={toolbarPrimaryButtonClass}
                >
                  <Plus size={14} />
                  Tạo đơn mới
                </button>
              )
            }
          />
        }
        footer={
          <StickyTableFooter
            page={page}
            totalPages={totalPages}
            pageSize={pageSize}
            total={total}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            onPageChange={(nextPage) => {
              setPage(nextPage);
              clearSelection();
            }}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
              clearSelection();
            }}
            pageSizeOptions={[20, 50, 100]}
            summarySlot={
              <>
                <span>
                  Tổng{' '}
                  <strong className="text-foreground-base font-semibold tabular-nums">
                    {total}
                  </strong>{' '}
                  đơn
                </span>
                {rawOrders.length > 0 ? (
                  <>
                    <span className="text-border hidden sm:inline">|</span>
                    <span className="hidden sm:inline">
                      {selectedOrderIds.length > 0
                        ? `Đã chọn (${selectedOrderIds.length}):`
                        : 'Tổng trang:'}{' '}
                      <strong className="text-foreground-base font-semibold tabular-nums">
                        {formatCurrency(pageSummary.total)}
                      </strong>
                    </span>
                    <span className="hidden md:inline">
                      Đã thu:{' '}
                      <strong className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(pageSummary.paid)}
                      </strong>
                    </span>
                  </>
                ) : null}
              </>
            }
          />
        }
      >
        {rawOrders.map((o: any) => {
          const rowId = `o:${o.id}`;
          const isSelected = selectedRowIds.has(rowId);
          const detailHref = `/orders/${o.orderNumber || o.id}`;

          return (
            <tr
              key={o.id}
              onClick={() => router.push(detailHref)}
              className={getDenseRowClass(isSelected, true)}
            >
              <DenseStickyCheckboxCell
                checked={isSelected}
                selected={isSelected}
                onCheckedChange={(_checked, shiftKey) => toggleRowSelection(rowId, shiftKey)}
              />

              {activeColumns.map((col) => {
                if (col.id === 'code') {
                  return (
                    <DenseStickyLeftCell
                      key={col.id}
                      selected={isSelected}
                      className={cn('whitespace-nowrap', col.width, col.minWidth)}
                    >
                      <Link
                        href={detailHref}
                        onClick={(e) => e.stopPropagation()}
                        className="text-primary-700 dark:text-primary-400 font-mono text-[12.5px] font-bold hover:underline"
                      >
                        {o.orderNumber || '—'}
                      </Link>
                    </DenseStickyLeftCell>
                  );
                }

                const alignClass =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left';

                return (
                  <td
                    key={col.id}
                    className={cn(
                      'border-border/60 whitespace-nowrap border-b border-r px-2.5 py-1.5 last:border-r-0',
                      alignClass,
                      getPriorityCellClass(col.priority),
                      col.width,
                      col.minWidth,
                    )}
                  >
                    {renderCellContent(o, col.id)}
                  </td>
                );
              })}

              <DenseStickyRightCell selected={isSelected} className="w-[78px]">
                <div className="flex items-center justify-center gap-1">
                  <Link
                    href={detailHref}
                    title="Xem chi tiết"
                    aria-label={`Xem đơn ${o.orderNumber || o.id}`}
                    className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                  >
                    <ExternalLink size={13} />
                  </Link>
                  <button
                    type="button"
                    title="Sao chép thành đơn mới"
                    aria-label={`Sao chép đơn ${o.orderNumber || o.id}`}
                    onClick={() => router.push(`/orders/new?copyFrom=${o.id}`)}
                    className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                  >
                    <CopyPlus size={13} />
                  </button>
                </div>
              </DenseStickyRightCell>
            </tr>
          );
        })}
      </DenseDataTable>
    </DataListPage>
  );
}
