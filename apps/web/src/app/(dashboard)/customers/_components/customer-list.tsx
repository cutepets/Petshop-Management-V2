'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BadgeCheck,
  CalendarDays,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { useDataListCore, useDataListSelection } from '@petshop/ui/data-list';
import { api } from '@/lib/api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { customerApi } from '@/lib/api/customer.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { CrmImportExportDropdown } from '@/components/crm/CrmImportExportDropdown';
import type { Customer } from '@petshop/shared';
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
import { cn, formatCurrency } from '@/lib/utils';

const CustomerFormModal = dynamic(
  () => import('./customer-form-modal').then((mod) => mod.CustomerFormModal),
  { ssr: false },
);

// ── Types & Constants ────────────────────────────────────────────────────────
type DisplayColumnId =
  | 'code'
  | 'name'
  | 'contact'
  | 'group'
  | 'address'
  | 'petCount'
  | 'petNames'
  | 'debt'
  | 'spaCount'
  | 'hotelCount'
  | 'tier'
  | 'points'
  | 'spent'
  | 'orders'
  | 'created'
  | 'status';

type PinFilterId = 'tier' | 'status';

const TIER_TABS: PageTabItem[] = [
  { id: '', label: 'Tất cả' },
  { id: 'BRONZE', label: 'Đồng' },
  { id: 'SILVER', label: 'Bạc' },
  { id: 'GOLD', label: 'Vàng' },
  { id: 'DIAMOND', label: 'Kim cương' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Trạng thái: Tất cả' },
  { value: 'true', label: 'Hoạt động' },
  { value: 'false', label: 'Vô hiệu hoá' },
];

const INITIAL_VISIBLE_COLUMNS: DisplayColumnId[] = [
  'code',
  'name',
  'contact',
  'group',
  'petCount',
  'debt',
  'tier',
  'spent',
  'status',
];

const COLUMN_OPTIONS: Array<DenseColumnDef<DisplayColumnId>> = [
  {
    id: 'code',
    label: 'Mã KH',
    width: 'w-[108px]',
    minWidth: 'min-w-[104px]',
    priority: 1,
    sticky: 'left',
  },
  { id: 'name', label: 'Khách hàng', minWidth: 'min-w-[170px]', priority: 1 },
  { id: 'contact', label: 'Liên hệ', minWidth: 'min-w-[136px]', priority: 1 },
  { id: 'group', label: 'Nhóm KH', minWidth: 'min-w-[116px]', priority: 3 },
  { id: 'address', label: 'Địa chỉ', minWidth: 'min-w-[160px]', priority: 4 },
  { id: 'petCount', label: 'Thú cưng', width: 'w-[84px]', align: 'center', priority: 3 },
  { id: 'petNames', label: 'Tên thú cưng', minWidth: 'min-w-[140px]', priority: 4 },
  { id: 'debt', label: 'Công nợ', width: 'w-[114px]', align: 'right', priority: 2 },
  { id: 'spaCount', label: 'Spa', width: 'w-[68px]', align: 'center', priority: 4 },
  { id: 'hotelCount', label: 'Hotel', width: 'w-[68px]', align: 'center', priority: 4 },
  { id: 'tier', label: 'Hạng', width: 'w-[112px]', align: 'center', priority: 2 },
  { id: 'points', label: 'Điểm', width: 'w-[96px]', align: 'right', priority: 3 },
  { id: 'spent', label: 'Chi tiêu', width: 'w-[120px]', align: 'right', priority: 2 },
  { id: 'orders', label: 'Đơn hàng', width: 'w-[84px]', align: 'center', priority: 3 },
  { id: 'created', label: 'Ngày tạo', width: 'w-[112px]', priority: 4 },
  { id: 'status', label: 'Trạng thái', width: 'w-[108px]', align: 'center', priority: 2 },
];

const LOCKED_COLUMNS = new Set<DisplayColumnId>(['code']);

const TIER_BADGE: Record<string, string> = {
  BRONZE: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  SILVER: 'border-slate-400/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  GOLD: 'border-yellow-500/35 bg-yellow-500/12 text-yellow-700 dark:text-yellow-300',
  DIAMOND: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
};

const TIER_LABEL: Record<string, string> = {
  BRONZE: 'Đồng',
  SILVER: 'Bạc',
  GOLD: 'Vàng',
  DIAMOND: 'Kim cương',
};

function TierBadge({ tier }: { tier: string }) {
  const label = TIER_LABEL[tier] ?? TIER_LABEL.BRONZE;
  const cls = TIER_BADGE[tier] ?? TIER_BADGE.BRONZE;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
        cls,
      )}
    >
      {label}
    </span>
  );
}

function getDisplayPoints(points: unknown) {
  const normalized = Number(points ?? 0);
  return Number.isFinite(normalized) ? Math.max(0, normalized) : 0;
}

// ── Main component ─────────────────────────────────────────────────────────────
export function CustomerList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const {
    hasAnyPermission,
    hasPermission,
    isLoading: isAuthLoading,
    isSuperAdmin,
  } = useAuthorization();

  const canReadCustomers = hasAnyPermission(['customer.read.all', 'customer.read.assigned']);
  const canCreateCustomer = hasPermission('customer.create');
  const canUpdateCustomer = hasPermission('customer.update');
  const canDeleteCustomer = hasPermission('customer.delete');
  const canImportCrm = hasAnyPermission([
    'customer.create',
    'customer.update',
    'pet.create',
    'pet.update',
  ]);

  const [search, setSearch] = useState('');
  const [tier, setTier] = useState('');
  const [isActiveFilter, setIsActiveFilter] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const reportSource = searchParams.get('from');
  const reportTab = searchParams.get('tab');
  const scopedBranchId = searchParams.get('branchId')?.trim() || undefined;
  const scopedDateFrom = searchParams.get('dateFrom')?.trim() || undefined;
  const scopedDateTo = searchParams.get('dateTo')?.trim() || undefined;
  const shouldApplyReportActivityRange =
    reportSource === 'reports' &&
    reportTab === 'customers' &&
    Boolean(scopedDateFrom && scopedDateTo);

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((column) => column.id),
    initialVisibleColumns: INITIAL_VISIBLE_COLUMNS,
    initialTopFilterVisibility: { tier: true, status: false },
    storageKey: 'customer-list-columns-v5',
  });

  const { columnSort, orderedVisibleColumns, visibleColumns, columnOrder } = dataListState;

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadCustomers) {
      router.replace('/dashboard');
    }
  }, [canReadCustomers, isAuthLoading, router]);

  useEffect(() => {
    const nextSearch = searchParams.get('search') ?? '';
    const nextTier = searchParams.get('tier') ?? '';
    const nextStatus = searchParams.get('status') ?? '';
    const nextPage = Number(searchParams.get('page') ?? '1');
    const nextPageSize = Number(searchParams.get('limit') ?? '20');

    setSearch((current) => (current !== nextSearch ? nextSearch : current));
    setTier((current) => (current !== nextTier ? nextTier : current));
    setIsActiveFilter((current) => (current !== nextStatus ? nextStatus : current));
    setPage((current) =>
      Number.isFinite(nextPage) && nextPage > 0
        ? current !== nextPage
          ? nextPage
          : current
        : current !== 1
          ? 1
          : current,
    );
    setPageSize((current) =>
      Number.isFinite(nextPageSize) && nextPageSize > 0
        ? current !== nextPageSize
          ? nextPageSize
          : current
        : current !== 20
          ? 20
          : current,
    );
  }, [searchParams]);

  useEffect(() => {
    if (isAuthLoading || !canReadCustomers) return;

    const nextParams = new URLSearchParams(searchParams.toString());

    if (search.trim()) nextParams.set('search', search.trim());
    else nextParams.delete('search');

    if (tier) nextParams.set('tier', tier);
    else nextParams.delete('tier');

    if (isActiveFilter) nextParams.set('status', isActiveFilter);
    else nextParams.delete('status');

    if (page > 1) nextParams.set('page', String(page));
    else nextParams.delete('page');

    if (pageSize !== 20) nextParams.set('limit', String(pageSize));
    else nextParams.delete('limit');

    const currentQuery = searchParams.toString();
    const nextQuery = nextParams.toString();
    if (currentQuery !== nextQuery) {
      router.replace(nextQuery ? `/customers?${nextQuery}` : '/customers', { scroll: false });
    }
  }, [
    canReadCustomers,
    isActiveFilter,
    isAuthLoading,
    page,
    pageSize,
    router,
    search,
    searchParams,
    tier,
  ]);

  // ── Queries ──────────────────────────────────────────────────────────────────
  const { data: groupsData } = useQuery({
    queryKey: ['settings', 'customer-groups'],
    queryFn: async () => {
      const res = await api.get('/customer-groups');
      return (res.data.data ?? []) as Array<{ id: string; name: string; color?: string }>;
    },
    staleTime: 5 * 60 * 1000,
  });

  const groupMap = useMemo(() => {
    const map: Record<string, { name: string; color?: string }> = {};
    for (const g of groupsData ?? []) map[g.id] = { name: g.name, color: g.color };
    return map;
  }, [groupsData]);

  const customerFilters = useMemo(
    () => ({
      search,
      tier: tier || undefined,
      isActive: isActiveFilter === '' ? undefined : isActiveFilter === 'true',
      branchId: scopedBranchId,
      dateFrom: shouldApplyReportActivityRange ? scopedDateFrom : undefined,
      dateTo: shouldApplyReportActivityRange ? scopedDateTo : undefined,
      page,
      limit: pageSize,
      sortBy: columnSort.columnId || undefined,
      sortOrder: (columnSort.direction as 'asc' | 'desc') || undefined,
    }),
    [
      columnSort.columnId,
      columnSort.direction,
      isActiveFilter,
      page,
      pageSize,
      scopedBranchId,
      scopedDateFrom,
      scopedDateTo,
      search,
      shouldApplyReportActivityRange,
      tier,
    ],
  );

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: [
      'customers',
      search,
      tier,
      isActiveFilter,
      scopedBranchId ?? 'all',
      shouldApplyReportActivityRange ? scopedDateFrom : '',
      shouldApplyReportActivityRange ? scopedDateTo : '',
      page,
      pageSize,
      columnSort.columnId,
      columnSort.direction,
    ],
    queryFn: () => customerApi.getCustomers(customerFilters),
  });

  // ── Computation ──────────────────────────────────────────────────────────────
  const rawCustomers = useMemo(() => data?.data ?? [], [data?.data]);
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);

  const processedCustomers = useMemo(
    () =>
      rawCustomers.map((customer: any) => ({
        ...customer,
        points: getDisplayPoints(customer.points),
      })),
    [rawCustomers],
  );

  const visibleRowIds = useMemo(
    () => processedCustomers.map((c: any) => `c:${c.id}`),
    [processedCustomers],
  );

  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleRowIds);

  const selectedCustomerIds = useMemo(
    () => Array.from(selectedRowIds).map((id) => id.replace(/^c:/, '')),
    [selectedRowIds],
  );

  const pageSummary = useMemo(() => {
    const targetRows =
      selectedCustomerIds.length > 0
        ? processedCustomers.filter((c: any) => selectedCustomerIds.includes(c.id))
        : processedCustomers;
    return targetRows.reduce(
      (acc: { spent: number; debt: number }, c: any) => {
        acc.spent += Number(c.totalSpent || 0);
        acc.debt += Number(c.debt || 0);
        return acc;
      },
      { spent: 0, debt: 0 },
    );
  }, [processedCustomers, selectedCustomerIds]);

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => customerApi.bulkDeleteCustomers(ids),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0)
        toast.success(`Đã xóa ${result.deletedIds.length} khách hàng`);
      if (result.blocked.length > 0)
        toast.error(`${result.blocked.length} khách hàng không thể xóa`);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      clearSelection();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Không thể xóa hàng loạt khách hàng');
    },
  });

  const hasActiveFilters = Boolean(
    search.trim() || tier || isActiveFilter || reportSource === 'reports',
  );

  const clearFilters = () => {
    setTier('');
    setIsActiveFilter('');
    setSearch('');
    setPage(1);
    if (reportSource === 'reports') {
      router.replace('/customers');
    }
  };

  const handleResetColumns = () => {
    try {
      window.localStorage.removeItem('customer-list-columns-v5');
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

  // Ensure sticky-left 'code' stays first among active columns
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

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + rawCustomers.length);

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadCustomers) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  const renderCellContent = (c: any, columnId: DisplayColumnId) => {
    switch (columnId) {
      case 'name':
        return (
          <div className="min-w-0">
            <div className="text-foreground-base group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate text-[13px] font-semibold">
              {c.fullName}
            </div>
            {c.notes ? (
              <div className="text-foreground-muted max-w-[200px] truncate text-[11px]">
                {c.notes}
              </div>
            ) : null}
          </div>
        );
      case 'contact':
        return (
          <div className="min-w-0">
            <div className="text-foreground-base text-[12.5px] font-medium tabular-nums">
              {c.phone || '—'}
            </div>
            {c.email ? (
              <div className="text-foreground-muted max-w-[160px] truncate text-[11px]">
                {c.email}
              </div>
            ) : null}
          </div>
        );
      case 'group':
        return c.groupId && groupMap[c.groupId] ? (
          <span className="text-foreground-secondary inline-flex items-center gap-1.5 text-[12px] font-medium">
            {groupMap[c.groupId].color ? (
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: groupMap[c.groupId].color }}
              />
            ) : null}
            <span className="truncate">{groupMap[c.groupId].name}</span>
          </span>
        ) : (
          <span className="text-foreground-muted text-[12px]">—</span>
        );
      case 'address':
        return (
          <div className="text-foreground-muted flex max-w-[210px] items-center gap-1 text-[12px]">
            <MapPin size={11} className="shrink-0 opacity-70" />
            <span className="truncate">{c.address || '—'}</span>
          </div>
        );
      case 'petCount':
        return (
          <span className="bg-background-tertiary text-foreground-secondary inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums">
            {c.pets?.length || 0}
          </span>
        );
      case 'petNames':
        return (
          <div
            className="text-foreground-muted max-w-[170px] truncate text-[12px]"
            title={c.pets?.map((p: any) => p.name).join(', ')}
          >
            {c.pets?.map((p: any) => p.name).join(', ') || '—'}
          </div>
        );
      case 'debt':
        return (
          <span
            className={cn(
              'text-[12.5px] font-semibold tabular-nums',
              (c.debt ?? 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground-secondary',
            )}
          >
            {formatCurrency(c.debt ?? 0)}
          </span>
        );
      case 'spaCount':
        return (
          <span className="text-foreground-secondary text-[12.5px] tabular-nums">
            {c.pets?.reduce((sum: number, p: any) => sum + (p._count?.groomingSessions || 0), 0) ||
              0}
          </span>
        );
      case 'hotelCount':
        return (
          <span className="text-foreground-secondary text-[12.5px] tabular-nums">
            {c._count?.hotelStays || 0}
          </span>
        );
      case 'tier':
        return <TierBadge tier={c.tier} />;
      case 'points':
        return (
          <span className="text-foreground-base text-[12.5px] font-semibold tabular-nums">
            {(c.points ?? 0).toLocaleString('vi-VN')}
          </span>
        );
      case 'spent':
        return (
          <span className="text-foreground-base text-[13px] font-semibold tabular-nums">
            {formatCurrency(c.totalSpent ?? 0)}
          </span>
        );
      case 'orders':
        return (
          <span className="bg-background-tertiary text-foreground-secondary inline-flex items-center rounded px-1.5 py-0.5 text-[11.5px] font-medium tabular-nums">
            {c.totalOrders ?? 0}
          </span>
        );
      case 'created':
        return (
          <span className="text-foreground-muted inline-flex items-center gap-1 text-[12px] tabular-nums">
            <CalendarDays size={11} className="shrink-0 opacity-70" />
            {c.createdAt ? new Date(c.createdAt).toLocaleDateString('vi-VN') : '—'}
          </span>
        );
      case 'status':
        return c.isActive !== false ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <BadgeCheck size={11} />
            Hoạt động
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            <AlertCircle size={11} />
            Vô hiệu
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <DataListPage
        tabs={
          <PageTabs
            fluid
            sticky={false}
            tabs={TIER_TABS.map((t) => (t.id === tier ? { ...t, badge: total } : t))}
            activeTab={tier}
            onChange={(nextTier) => {
              setTier(nextTier);
              setPage(1);
              clearSelection();
            }}
            rightSlot={
              <Link
                href="/pets"
                className="border-input-border bg-background-base text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors"
              >
                Quản lý thú cưng
                <ExternalLink size={11} />
              </Link>
            }
          />
        }
        toolbar={
          <FilterBar
            searchValue={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Tìm tên, mã KH, SĐT, email..."
            filters={
              <>
                <FilterSelectChip
                  ariaLabel="Lọc theo trạng thái"
                  value={isActiveFilter}
                  onChange={(value) => {
                    setIsActiveFilter(value);
                    setPage(1);
                  }}
                  options={STATUS_OPTIONS}
                />
                {reportSource === 'reports' ? (
                  <FilterChip
                    label={
                      scopedDateFrom && scopedDateTo
                        ? `Từ báo cáo: ${scopedDateFrom} → ${scopedDateTo}`
                        : 'Mở từ báo cáo'
                    }
                    onRemove={() => router.replace('/customers')}
                  />
                ) : null}
              </>
            }
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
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
                  onReorder={(sourceId, targetId) =>
                    dataListState.reorderColumn(sourceId, targetId)
                  }
                  onReset={handleResetColumns}
                />

                <CrmImportExportDropdown
                  canImport={canImportCrm}
                  customerFilters={customerFilters}
                  selectedCustomerIds={selectedCustomerIds}
                  currentPageCount={processedCustomers.length}
                  totalCustomerCount={total}
                  onImported={() => {
                    queryClient.invalidateQueries({ queryKey: ['customers'] });
                    queryClient.invalidateQueries({ queryKey: ['pets'] });
                  }}
                />
              </>
            }
            primaryAction={
              canCreateCustomer ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(null);
                    setIsModalOpen(true);
                  }}
                  className={toolbarPrimaryButtonClass}
                >
                  <Plus size={14} />
                  Thêm khách hàng
                </button>
              ) : null
            }
          />
        }
        bulkBar={
          <DenseBulkBar selectedCount={selectedRowIds.size} onClear={clearSelection}>
            {canDeleteCustomer && isSuperAdmin() ? (
              <button
                type="button"
                disabled={bulkDeleteMutation.isPending}
                onClick={async () => {
                  if (
                    await confirmDialog(`Xóa ${selectedCustomerIds.length} khách hàng đã chọn?`)
                  ) {
                    bulkDeleteMutation.mutate(selectedCustomerIds);
                  }
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 text-[12px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-400"
              >
                <Trash2 size={12} />
                Xóa ({selectedCustomerIds.length})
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
          isEmpty={!isLoading && !isError && processedCustomers.length === 0}
          errorState={<ErrorState onRetry={() => refetch()} />}
          emptyState={
            <EmptyState
              icon={<Users size={18} strokeWidth={1.75} />}
              title={
                hasActiveFilters ? 'Không tìm thấy khách hàng phù hợp' : 'Chưa có khách hàng nào'
              }
              description={
                hasActiveFilters
                  ? 'Thử thay đổi từ khóa tìm kiếm hoặc bỏ bớt điều kiện lọc.'
                  : 'Thêm khách hàng đầu tiên để quản lý hồ sơ, thú cưng và tích điểm.'
              }
              action={
                hasActiveFilters ? (
                  <button type="button" onClick={clearFilters} className={toolbarIconButtonClass}>
                    Xóa bộ lọc
                  </button>
                ) : canCreateCustomer ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomer(null);
                      setIsModalOpen(true);
                    }}
                    className={toolbarPrimaryButtonClass}
                  >
                    <Plus size={14} />
                    Thêm khách hàng
                  </button>
                ) : null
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
                    khách hàng
                  </span>
                  {processedCustomers.length > 0 ? (
                    <>
                      <span className="text-border hidden sm:inline">|</span>
                      <span className="hidden sm:inline">
                        {selectedCustomerIds.length > 0
                          ? `Đã chọn (${selectedCustomerIds.length}) — Chi tiêu:`
                          : 'Chi tiêu trang:'}{' '}
                        <strong className="text-foreground-base font-semibold tabular-nums">
                          {formatCurrency(pageSummary.spent)}
                        </strong>
                      </span>
                      {pageSummary.debt > 0 ? (
                        <span className="hidden md:inline">
                          Công nợ:{' '}
                          <strong className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                            {formatCurrency(pageSummary.debt)}
                          </strong>
                        </span>
                      ) : null}
                    </>
                  ) : null}
                </>
              }
            />
          }
        >
          {processedCustomers.map((c: any) => {
            const rowId = `c:${c.id}`;
            const isSelected = selectedRowIds.has(rowId);
            const detailHref = `/customers/${c.id}`;

            return (
              <tr
                key={c.id}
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
                          {c.customerCode || '—'}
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
                      {renderCellContent(c, col.id)}
                    </td>
                  );
                })}

                <DenseStickyRightCell selected={isSelected} className="w-[78px]">
                  <div className="flex items-center justify-center gap-1">
                    <Link
                      href={detailHref}
                      title="Xem hồ sơ khách hàng"
                      aria-label={`Xem khách hàng ${c.fullName}`}
                      className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                    >
                      <ExternalLink size={13} />
                    </Link>
                    {canUpdateCustomer ? (
                      <button
                        type="button"
                        title="Sửa nhanh"
                        aria-label={`Sửa khách hàng ${c.fullName}`}
                        onClick={() => {
                          setEditingCustomer(c);
                          setIsModalOpen(true);
                        }}
                        className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                      >
                        <Pencil size={13} />
                      </button>
                    ) : null}
                  </div>
                </DenseStickyRightCell>
              </tr>
            );
          })}
        </DenseDataTable>
      </DataListPage>

      {isModalOpen ? (
        <CustomerFormModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          initialData={editingCustomer}
        />
      ) : null}
    </>
  );
}
