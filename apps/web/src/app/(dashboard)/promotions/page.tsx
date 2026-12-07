'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgePercent, CalendarClock, Edit3, Plus, Power, RefreshCw } from 'lucide-react';
import { useDataListCore, useDataListSelection } from '@petshop/ui/data-list';
import { api } from '@/lib/api';
import { promotionApi, type Promotion, type PromotionPayload } from '@/lib/api/promotion.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { AppDialog } from '@/components/ui/app-dialog';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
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
  FilterSelectChip,
  StickyTableFooter,
  getDenseRowClass,
  getPriorityCellClass,
  toolbarIconButtonClass,
  toolbarPrimaryButtonClass,
  type DenseColumnDef,
} from '@/components/ui/dense-data-table';
import { cn } from '@/lib/utils';

type DisplayColumnId =
  | 'program'
  | 'type'
  | 'status'
  | 'validity'
  | 'scope'
  | 'reward'
  | 'redeemed'
  | 'budget'
  | 'vouchers'
  | 'priority';

type PinFilterId = 'status' | 'type' | 'branch';
type FormMode = 'create' | 'edit';

type BranchOption = { id: string; name: string; isActive?: boolean };
type CustomerGroupOption = { id: string; name: string };

type PromotionFormState = {
  code: string;
  name: string;
  description: string;
  type: string;
  status: string;
  priority: string;
  startsAt: string;
  endsAt: string;
  noEndDate: boolean;
  useAdvancedSchedule: boolean;
  scheduleMonths: string;
  scheduleMonthDays: string;
  scheduleWeekdays: number[];
  scheduleStartTime: string;
  scheduleEndTime: string;
  allBranches: boolean;
  branchIds: string[];
  allCustomerGroups: boolean;
  customerGroupIds: string[];
  customerTier: string;
  minOrderSubtotal: string;
  rewardScope: string;
  rewardType: string;
  rewardValue: string;
  maxDiscount: string;
  productIds: string;
  serviceIds: string;
  categories: string;
  buyProductIds: string;
  buyQuantity: string;
  giftProductId: string;
  giftServiceId: string;
  giftDescription: string;
  giftQuantity: string;
  giftUnitPrice: string;
  birthdayTarget: string;
  birthdayWindowDays: string;
  allowStacking: boolean;
  usageLimit: string;
  budgetLimit: string;
  createVoucherBatch: boolean;
  voucherBatchName: string;
  voucherPrefix: string;
  voucherQuantity: string;
  voucherUsageLimitPerCode: string;
  voucherExpiresAt: string;
};

const STATUS_TABS: PageTabItem[] = [
  { id: '', label: 'Tất cả' },
  { id: 'ACTIVE', label: 'Đang chạy' },
  { id: 'DRAFT', label: 'Nháp' },
  { id: 'PAUSED', label: 'Tạm dừng' },
  { id: 'EXPIRED', label: 'Hết hạn' },
  { id: 'ARCHIVED', label: 'Lưu trữ' },
];

const INITIAL_VISIBLE_COLUMNS: DisplayColumnId[] = [
  'program',
  'type',
  'status',
  'validity',
  'scope',
  'reward',
  'redeemed',
  'budget',
  'vouchers',
];

const COLUMN_OPTIONS: Array<DenseColumnDef<DisplayColumnId>> = [
  { id: 'program', label: 'Chương trình', minWidth: 'min-w-[210px]', priority: 1, sticky: 'left' },
  { id: 'type', label: 'Loại', width: 'w-[120px]', priority: 2 },
  { id: 'status', label: 'Trạng thái', width: 'w-[104px]', align: 'center', priority: 1 },
  { id: 'validity', label: 'Hiệu lực', minWidth: 'min-w-[165px]', priority: 3 },
  { id: 'scope', label: 'Phạm vi', minWidth: 'min-w-[155px]', priority: 3 },
  { id: 'reward', label: 'Khuyến mãi', minWidth: 'min-w-[180px]', priority: 2 },
  { id: 'redeemed', label: 'Đã dùng', width: 'w-[84px]', align: 'right', priority: 2 },
  { id: 'budget', label: 'Ngân sách', width: 'w-[145px]', align: 'right', priority: 3 },
  { id: 'vouchers', label: 'Voucher', width: 'w-[80px]', align: 'right', priority: 4 },
  { id: 'priority', label: 'Ưu tiên', width: 'w-[76px]', align: 'right', priority: 4 },
];

const LOCKED_COLUMNS = new Set<DisplayColumnId>(['program']);

const TYPE_LABELS: Record<string, string> = {
  DISCOUNT: 'Chiết khấu',
  BUY_X_GET_Y: 'Mua tặng',
  VOUCHER: 'Voucher',
  BIRTHDAY: 'Sinh nhật',
  AUTO_VOUCHER: 'Voucher tự động',
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Nháp',
  ACTIVE: 'Đang chạy',
  PAUSED: 'Tạm dừng',
  EXPIRED: 'Hết hạn',
  ARCHIVED: 'Lưu trữ',
};

const WEEKDAYS = [
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 4, label: 'T5' },
  { value: 5, label: 'T6' },
  { value: 6, label: 'T7' },
  { value: 7, label: 'CN' },
];

const money = (value: number | null | undefined) =>
  new Intl.NumberFormat('vi-VN').format(Number(value) || 0);
const formatMoneyInput = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits ? new Intl.NumberFormat('vi-VN').format(Number(digits)) : '';
};
const normalizeMoneyInput = (value: string) => value.replace(/\D/g, '');
const toDateTimeLocal = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const parseNumberList = (value: string) =>
  value
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0);
const parseTextList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
const numberOrUndefined = (value: string) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
};
const moneyOrUndefined = (value: string) => {
  const number = Number(normalizeMoneyInput(value));
  return Number.isFinite(number) && number >= 0 ? number : undefined;
};

const defaultForm = (): PromotionFormState => ({
  code: '',
  name: '',
  description: '',
  type: 'DISCOUNT',
  status: 'DRAFT',
  priority: '0',
  startsAt: '',
  endsAt: '',
  noEndDate: false,
  useAdvancedSchedule: false,
  scheduleMonths: '',
  scheduleMonthDays: '',
  scheduleWeekdays: [],
  scheduleStartTime: '',
  scheduleEndTime: '',
  allBranches: true,
  branchIds: [],
  allCustomerGroups: true,
  customerGroupIds: [],
  customerTier: '',
  minOrderSubtotal: '100000',
  rewardScope: 'ORDER',
  rewardType: 'PERCENT_OFF',
  rewardValue: '10',
  maxDiscount: '50000',
  productIds: '',
  serviceIds: '',
  categories: '',
  buyProductIds: '',
  buyQuantity: '1',
  giftProductId: '',
  giftServiceId: '',
  giftDescription: '',
  giftQuantity: '1',
  giftUnitPrice: '0',
  birthdayTarget: 'CUSTOMER_OR_PET',
  birthdayWindowDays: '7',
  allowStacking: false,
  usageLimit: '',
  budgetLimit: '',
  createVoucherBatch: false,
  voucherBatchName: '',
  voucherPrefix: 'VC',
  voucherQuantity: '100',
  voucherUsageLimitPerCode: '1',
  voucherExpiresAt: '',
});

const formFromPromotion = (promotion: Promotion): PromotionFormState => {
  const conditions = promotion.conditions ?? {};
  const reward = promotion.reward ?? {};
  const schedule = promotion.schedules?.[0];
  const timeRange = schedule?.timeRanges?.[0];
  return {
    ...defaultForm(),
    code: promotion.code,
    name: promotion.name,
    description: promotion.description ?? '',
    type: promotion.type,
    status: promotion.status,
    priority: String(promotion.priority ?? 0),
    startsAt: toDateTimeLocal(promotion.startsAt),
    endsAt: toDateTimeLocal(promotion.endsAt),
    noEndDate: !promotion.endsAt,
    useAdvancedSchedule: Boolean(promotion.schedules?.length),
    scheduleMonths: (schedule?.months ?? []).join(', '),
    scheduleMonthDays: (schedule?.monthDays ?? []).join(', '),
    scheduleWeekdays: schedule?.weekdays ?? [],
    scheduleStartTime: timeRange?.start ?? '',
    scheduleEndTime: timeRange?.end ?? '',
    allBranches: !promotion.branchIds?.length,
    branchIds: promotion.branchIds ?? [],
    allCustomerGroups: !promotion.customerGroupIds?.length,
    customerGroupIds: promotion.customerGroupIds ?? [],
    customerTier: Array.isArray((conditions as any).customerTiers)
      ? String((conditions as any).customerTiers[0] ?? '')
      : '',
    minOrderSubtotal: String((conditions as any).minOrderSubtotal ?? ''),
    rewardScope: String((reward as any).scope ?? 'ORDER'),
    rewardType: String((reward as any).type ?? 'PERCENT_OFF'),
    rewardValue: String((reward as any).value ?? ''),
    maxDiscount: String((reward as any).maxDiscount ?? ''),
    productIds: ((conditions as any).productIds ?? []).join(', '),
    serviceIds: ((conditions as any).serviceIds ?? []).join(', '),
    categories: ((conditions as any).categories ?? []).join(', '),
    buyProductIds: ((conditions as any).buyProductIds ?? []).join(', '),
    buyQuantity: String((conditions as any).buyQuantity ?? 1),
    giftProductId: String((reward as any).productId ?? ''),
    giftServiceId: String((reward as any).serviceId ?? ''),
    giftDescription: String((reward as any).description ?? ''),
    giftQuantity: String((reward as any).quantity ?? 1),
    giftUnitPrice: String((reward as any).unitPrice ?? 0),
    birthdayTarget: String((conditions as any).birthdayTarget ?? 'CUSTOMER_OR_PET'),
    birthdayWindowDays: String((conditions as any).birthdayWindowDays ?? 7),
    allowStacking: Boolean(promotion.allowStacking),
    usageLimit: String(promotion.usageLimit ?? ''),
    budgetLimit: String(promotion.budgetLimit ?? ''),
  };
};

function buildPromotionPayload(form: PromotionFormState): PromotionPayload {
  const conditions: Record<string, unknown> = {};
  const minOrderSubtotal = moneyOrUndefined(form.minOrderSubtotal);
  if (minOrderSubtotal !== undefined) conditions.minOrderSubtotal = minOrderSubtotal;
  if (form.customerTier) conditions.customerTiers = [form.customerTier];

  const productIds = parseTextList(form.productIds);
  const serviceIds = parseTextList(form.serviceIds);
  const categories = parseTextList(form.categories);
  if (productIds.length) conditions.productIds = productIds;
  if (serviceIds.length) conditions.serviceIds = serviceIds;
  if (categories.length) conditions.categories = categories;

  let reward: Record<string, unknown> = {
    type: form.rewardType,
    scope: form.rewardScope,
    value:
      form.rewardType === 'AMOUNT_OFF'
        ? (moneyOrUndefined(form.rewardValue) ?? 0)
        : (numberOrUndefined(form.rewardValue) ?? 0),
  };
  const maxDiscount = moneyOrUndefined(form.maxDiscount);
  if (form.rewardType === 'PERCENT_OFF' && maxDiscount !== undefined)
    reward.maxDiscount = maxDiscount;

  if (form.type === 'BUY_X_GET_Y') {
    const buyProductIds = parseTextList(form.buyProductIds);
    if (buyProductIds.length) conditions.buyProductIds = buyProductIds;
    conditions.buyQuantity = Math.max(1, Number(form.buyQuantity) || 1);
    reward = {
      type: 'FREE_ITEM',
      scope: 'ITEM',
      productId: form.giftProductId || undefined,
      serviceId: form.giftServiceId || undefined,
      description: form.giftDescription || form.name,
      quantity: Math.max(1, Number(form.giftQuantity) || 1),
      unitPrice: moneyOrUndefined(form.giftUnitPrice) ?? 0,
    };
  }

  if (form.type === 'BIRTHDAY') {
    conditions.birthdayTarget = form.birthdayTarget;
    conditions.birthdayWindowDays = numberOrUndefined(form.birthdayWindowDays) ?? 0;
  }

  const schedules = form.useAdvancedSchedule
    ? [
        {
          months: parseNumberList(form.scheduleMonths),
          monthDays: parseNumberList(form.scheduleMonthDays),
          weekdays: form.scheduleWeekdays,
          timeRanges:
            form.scheduleStartTime && form.scheduleEndTime
              ? [{ start: form.scheduleStartTime, end: form.scheduleEndTime }]
              : [],
        },
      ]
    : [];

  return {
    code: form.code.trim(),
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    type: form.type,
    status: form.status,
    priority: Number(form.priority) || 0,
    startsAt: form.startsAt || undefined,
    endsAt: form.noEndDate ? undefined : form.endsAt || undefined,
    branchIds: form.allBranches ? [] : form.branchIds,
    customerGroupIds: form.allCustomerGroups ? [] : form.customerGroupIds,
    conditions,
    reward,
    schedules,
    allowStacking: form.allowStacking,
    usageLimit: numberOrUndefined(form.usageLimit),
    budgetLimit: moneyOrUndefined(form.budgetLimit),
    voucherBatch:
      form.type === 'VOUCHER' && form.createVoucherBatch
        ? {
            name: form.voucherBatchName || `${form.name.trim()} batch`,
            prefix: form.voucherPrefix || undefined,
            quantity: Math.max(1, Number(form.voucherQuantity) || 1),
            usageLimitPerCode: Math.max(1, Number(form.voucherUsageLimitPerCode) || 1),
            expiresAt: form.voucherExpiresAt || undefined,
          }
        : undefined,
  };
}

export default function PromotionsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [branchId, setBranchId] = useState('');
  const [validityState, setValidityState] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [modalState, setModalState] = useState<{ mode: FormMode; promotion?: Promotion } | null>(
    null,
  );

  const promotionsQuery = useQuery({
    queryKey: ['promotions'],
    queryFn: () => promotionApi.list(),
  });
  const { data: summary } = useQuery({
    queryKey: ['promotions', 'summary'],
    queryFn: promotionApi.reportSummary,
    staleTime: 60 * 1000,
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['settings', 'branches'],
    queryFn: async () => {
      const response = await api.get('/settings/branches');
      return (response.data.data ?? response.data ?? []) as BranchOption[];
    },
    staleTime: 5 * 60 * 1000,
  });
  const { data: customerGroups = [] } = useQuery({
    queryKey: ['settings', 'customer-groups'],
    queryFn: async () => {
      const response = await api.get('/customer-groups');
      return (response.data.data ?? []) as CustomerGroupOption[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((column) => column.id),
    initialVisibleColumns: INITIAL_VISIBLE_COLUMNS,
    initialTopFilterVisibility: { status: true, type: true, branch: true },
    storageKey: 'promotions-datalist-v2',
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['promotions'] });
  };

  const savePromotion = useMutation({
    mutationFn: ({
      mode,
      promotion,
      payload,
    }: {
      mode: FormMode;
      promotion?: Promotion;
      payload: PromotionPayload;
    }) =>
      mode === 'edit' && promotion
        ? promotionApi.update(promotion.id, payload)
        : promotionApi.create(payload),
    onSuccess: () => {
      toast.success('Đã lưu chương trình khuyến mãi');
      setModalState(null);
      invalidate();
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message || 'Không lưu được khuyến mãi'),
  });

  const activate = useMutation({
    mutationFn: (promotion: Promotion) =>
      promotion.status === 'ACTIVE'
        ? promotionApi.deactivate(promotion.id)
        : promotionApi.activate(promotion.id),
    onSuccess: invalidate,
  });

  const promotions = useMemo(() => promotionsQuery.data ?? [], [promotionsQuery.data]);
  const branchLookup = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch.name])),
    [branches],
  );

  const filteredPromotions = useMemo(() => {
    const now = Date.now();
    const needle = search.trim().toLowerCase();
    return promotions.filter((promotion) => {
      const matchesSearch =
        !needle ||
        promotion.code.toLowerCase().includes(needle) ||
        promotion.name.toLowerCase().includes(needle) ||
        String(promotion.description ?? '')
          .toLowerCase()
          .includes(needle);
      const matchesStatus = !status || promotion.status === status;
      const matchesType = !type || promotion.type === type;
      const matchesBranch = !branchId || promotion.branchIds?.includes(branchId);
      const starts = promotion.startsAt ? new Date(promotion.startsAt).getTime() : null;
      const ends = promotion.endsAt ? new Date(promotion.endsAt).getTime() : null;
      const matchesValidity =
        !validityState ||
        (validityState === 'upcoming' && starts != null && starts > now) ||
        (validityState === 'running' &&
          (starts == null || starts <= now) &&
          (ends == null || ends >= now)) ||
        (validityState === 'expired' && ends != null && ends < now);
      return matchesSearch && matchesStatus && matchesType && matchesBranch && matchesValidity;
    });
  }, [branchId, promotions, search, status, type, validityState]);

  const total = filteredPromotions.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const rangeStart = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, currentPage * pageSize);
  const pagedPromotions = filteredPromotions.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const rowIds = pagedPromotions.map((promotion) => promotion.id);
  const selection = useDataListSelection(rowIds);

  const activeCount = useMemo(
    () => promotions.filter((promotion) => promotion.status === 'ACTIVE').length,
    [promotions],
  );

  const activeColumns = useMemo(() => {
    const colMap = new Map(COLUMN_OPTIONS.map((c) => [c.id, c]));
    const list: DenseColumnDef<DisplayColumnId>[] = [];
    const programCol = colMap.get('program');
    if (programCol) list.push(programCol);
    for (const id of dataListState.orderedVisibleColumns) {
      if (id === 'program') continue;
      const col = colMap.get(id);
      if (col) list.push(col);
    }
    return list;
  }, [dataListState.orderedVisibleColumns]);

  const hasActiveFilters = Boolean(search.trim() || status || type || branchId || validityState);

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setType('');
    setBranchId('');
    setValidityState('');
    setPage(1);
  };

  const handleResetColumns = () => {
    try {
      window.localStorage.removeItem('promotions-datalist-v2');
    } catch {
      // ignore storage errors
    }
    const defaultVisible = new Set<DisplayColumnId>(INITIAL_VISIBLE_COLUMNS);
    COLUMN_OPTIONS.forEach((col) => {
      const shouldShow = defaultVisible.has(col.id);
      if (dataListState.visibleColumns.has(col.id) !== shouldShow) {
        dataListState.toggleColumn(col.id);
      }
    });
  };

  const totalDiscountGiven = (summary?.discountAmount ?? 0) + (summary?.giftValue ?? 0);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <DataListPage
        tabs={
          <PageTabs
            fluid
            sticky={false}
            tabs={STATUS_TABS.map((t) => {
              if (t.id === '') return { ...t, badge: promotions.length };
              if (t.id === 'ACTIVE') return { ...t, badge: activeCount };
              return t;
            })}
            activeTab={status}
            onChange={(nextStatus) => {
              setStatus(nextStatus);
              setPage(1);
              selection.clearSelection();
            }}
            rightSlot={
              <div className="text-foreground-muted flex items-center gap-3 text-[12px]">
                <span>
                  Lượt áp dụng:{' '}
                  <strong className="text-foreground-base font-semibold tabular-nums">
                    {summary?.redemptionCount ?? 0}
                  </strong>
                </span>
                <span className="text-border">|</span>
                <span>
                  Tổng giảm/tặng:{' '}
                  <strong className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {money(totalDiscountGiven)}đ
                  </strong>
                </span>
              </div>
            }
          />
        }
        toolbar={
          <FilterBar
            searchValue={search}
            onSearchChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            searchPlaceholder="Tìm mã, tên, mô tả chương trình..."
            filters={
              <>
                <FilterSelectChip
                  ariaLabel="Lọc theo loại khuyến mãi"
                  value={type}
                  onChange={(value) => {
                    setType(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Loại: Tất cả' },
                    ...Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label })),
                  ]}
                />
                <FilterSelectChip
                  ariaLabel="Lọc theo chi nhánh"
                  value={branchId}
                  onChange={(value) => {
                    setBranchId(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Chi nhánh: Tất cả' },
                    ...branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  ]}
                />
                <FilterSelectChip
                  ariaLabel="Lọc theo hiệu lực"
                  value={validityState}
                  onChange={(value) => {
                    setValidityState(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Hiệu lực: Tất cả' },
                    { value: 'upcoming', label: 'Sắp diễn ra' },
                    { value: 'running', label: 'Đang hiệu lực' },
                    { value: 'expired', label: 'Đã hết hạn' },
                  ]}
                />
              </>
            }
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
            actions={
              <>
                <button
                  type="button"
                  onClick={() => promotionsQuery.refetch()}
                  disabled={promotionsQuery.isFetching}
                  className={toolbarIconButtonClass}
                  title="Làm mới danh sách"
                >
                  <RefreshCw
                    size={14}
                    className={cn(promotionsQuery.isFetching && 'animate-spin')}
                  />
                  <span className="hidden lg:inline">Làm mới</span>
                </button>
                <ColumnConfigButton
                  columns={COLUMN_OPTIONS}
                  columnOrder={dataListState.columnOrder}
                  visibleColumns={dataListState.visibleColumns}
                  lockedColumnIds={LOCKED_COLUMNS}
                  onToggle={(columnId) => dataListState.toggleColumn(columnId)}
                  onReorder={(sourceId, targetId) =>
                    dataListState.reorderColumn(sourceId, targetId)
                  }
                  onReset={handleResetColumns}
                />
              </>
            }
            primaryAction={
              <button
                type="button"
                onClick={() => setModalState({ mode: 'create' })}
                className={toolbarPrimaryButtonClass}
              >
                <Plus size={14} />
                Tạo khuyến mãi
              </button>
            }
          />
        }
        bulkBar={
          <DenseBulkBar
            selectedCount={selection.selectedRowIds.size}
            onClear={selection.clearSelection}
          >
            <span className="text-foreground-muted text-[12px]">
              Đã chọn {selection.selectedRowIds.size} chương trình khuyến mãi.
            </span>
          </DenseBulkBar>
        }
      >
        <DenseDataTable
          columns={activeColumns}
          selectable
          allSelected={selection.allVisibleSelected}
          onSelectAll={selection.toggleSelectAllVisible}
          hasActionsColumn
          actionsLabel="Thao tác"
          actionsWidth="w-[126px]"
          isLoading={promotionsQuery.isLoading}
          isError={promotionsQuery.isError}
          isEmpty={
            !promotionsQuery.isLoading && !promotionsQuery.isError && pagedPromotions.length === 0
          }
          errorState={<ErrorState onRetry={() => promotionsQuery.refetch()} />}
          emptyState={
            <EmptyState
              icon={<BadgePercent size={18} strokeWidth={1.75} />}
              title={
                hasActiveFilters
                  ? 'Không tìm thấy khuyến mãi phù hợp'
                  : 'Chưa có chương trình khuyến mãi nào'
              }
              description={
                hasActiveFilters
                  ? 'Thử điều chỉnh từ khóa hoặc bỏ bớt điều kiện lọc.'
                  : 'Tạo chương trình chiết khấu, mua tặng hoặc voucher cho khách hàng.'
              }
              action={
                hasActiveFilters ? (
                  <button type="button" onClick={clearFilters} className={toolbarIconButtonClass}>
                    Xóa bộ lọc
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setModalState({ mode: 'create' })}
                    className={toolbarPrimaryButtonClass}
                  >
                    <Plus size={14} />
                    Tạo khuyến mãi
                  </button>
                )
              }
            />
          }
          footer={
            <StickyTableFooter
              page={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              total={total}
              rangeStart={rangeStart}
              rangeEnd={rangeEnd}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                selection.clearSelection();
              }}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
                selection.clearSelection();
              }}
              pageSizeOptions={[20, 50, 100]}
              summarySlot={
                <>
                  <span>
                    Tổng{' '}
                    <strong className="text-foreground-base font-semibold tabular-nums">
                      {total}
                    </strong>{' '}
                    chương trình
                  </span>
                  <span className="text-border hidden sm:inline">|</span>
                  <span className="hidden sm:inline">
                    Đang chạy:{' '}
                    <strong className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {activeCount}
                    </strong>
                  </span>
                  <span className="hidden md:inline">
                    Tổng giảm/tặng:{' '}
                    <strong className="text-foreground-base font-semibold tabular-nums">
                      {money(totalDiscountGiven)}đ
                    </strong>
                  </span>
                </>
              }
            />
          }
        >
          {pagedPromotions.map((promotion) => {
            const isSelected = selection.selectedRowIds.has(promotion.id);
            return (
              <tr
                key={promotion.id}
                onClick={() => setModalState({ mode: 'edit', promotion })}
                className={getDenseRowClass(isSelected, true)}
              >
                <DenseStickyCheckboxCell
                  checked={isSelected}
                  selected={isSelected}
                  onCheckedChange={() => selection.toggleRowSelection(promotion.id)}
                />

                {activeColumns.map((col) => {
                  if (col.id === 'program') {
                    return (
                      <DenseStickyLeftCell
                        key={col.id}
                        selected={isSelected}
                        className={cn('whitespace-nowrap', col.width, col.minWidth)}
                      >
                        <div className="min-w-0 max-w-[260px]">
                          <div className="text-foreground-base group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate text-[13px] font-semibold">
                            {promotion.name}
                          </div>
                          <div className="text-foreground-muted truncate font-mono text-[11px]">
                            {promotion.code}
                          </div>
                        </div>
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
                      key={`${promotion.id}:${col.id}`}
                      className={cn(
                        'border-border/60 text-foreground-base whitespace-nowrap border-b border-r px-2.5 py-1.5 text-[12.5px] last:border-r-0',
                        alignClass,
                        getPriorityCellClass(col.priority),
                        col.width,
                        col.minWidth,
                      )}
                    >
                      {renderPromotionCell({
                        columnId: col.id,
                        promotion,
                        branchLookup,
                      })}
                    </td>
                  );
                })}

                <DenseStickyRightCell selected={isSelected} className="w-[126px]">
                  <div className="flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => setModalState({ mode: 'edit', promotion })}
                      className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                      title="Sửa chương trình"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => activate.mutate(promotion)}
                      disabled={activate.isPending}
                      className={cn(
                        'inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-semibold transition-colors disabled:opacity-50',
                        promotion.status === 'ACTIVE'
                          ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300'
                          : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300',
                      )}
                    >
                      <Power size={11} />
                      {promotion.status === 'ACTIVE' ? 'Dừng' : 'Bật'}
                    </button>
                  </div>
                </DenseStickyRightCell>
              </tr>
            );
          })}
        </DenseDataTable>
      </DataListPage>

      {modalState ? (
        <PromotionFormModal
          mode={modalState.mode}
          promotion={modalState.promotion}
          branches={branches}
          customerGroups={customerGroups}
          isSaving={savePromotion.isPending}
          onClose={() => setModalState(null)}
          onSubmit={(payload) =>
            savePromotion.mutate({
              mode: modalState.mode,
              promotion: modalState.promotion,
              payload,
            })
          }
        />
      ) : null}
    </div>
  );
}

function renderPromotionCell({
  columnId,
  promotion,
  branchLookup,
}: {
  columnId: DisplayColumnId;
  promotion: Promotion;
  branchLookup: Map<string, string>;
}) {
  if (columnId === 'type')
    return (
      <span className="text-foreground-secondary">
        {TYPE_LABELS[promotion.type] ?? promotion.type}
      </span>
    );
  if (columnId === 'status') return <StatusBadge status={promotion.status} />;
  if (columnId === 'validity') return <Validity promotion={promotion} />;
  if (columnId === 'scope')
    return <ScopeSummary promotion={promotion} branchLookup={branchLookup} />;
  if (columnId === 'reward') return <RewardSummary promotion={promotion} />;
  if (columnId === 'redeemed')
    return (
      <span className="font-semibold tabular-nums">
        {promotion.redeemedCount ?? promotion._count?.redemptions ?? 0}
      </span>
    );
  if (columnId === 'budget') {
    return (
      <span className="tabular-nums">
        <span className="font-semibold">{money(promotion.budgetUsed)}đ</span>
        {promotion.budgetLimit ? (
          <span className="text-foreground-muted"> / {money(promotion.budgetLimit)}đ</span>
        ) : null}
      </span>
    );
  }
  if (columnId === 'vouchers')
    return <span className="tabular-nums">{promotion._count?.voucherCodes ?? 0}</span>;
  if (columnId === 'priority')
    return <span className="tabular-nums">{promotion.priority ?? 0}</span>;
  return null;
}

function StatusBadge({ status }: { status: string }) {
  const active = status === 'ACTIVE';
  const paused = status === 'PAUSED';
  return (
    <span
      className={cn(
        'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
        active
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : paused
            ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            : 'border-border bg-background-tertiary text-foreground-muted',
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function Validity({ promotion }: { promotion: Promotion }) {
  return (
    <div className="space-y-0.5 text-[11.5px] leading-tight">
      <div className="text-foreground-base tabular-nums">
        {formatDateTime(promotion.startsAt) || 'Không giới hạn'}
      </div>
      <div className="text-foreground-muted tabular-nums">
        → {formatDateTime(promotion.endsAt) || 'Không hết hạn'}
      </div>
      {promotion.schedules?.length ? (
        <div className="text-primary-600 dark:text-primary-400 inline-flex items-center gap-1 text-[10.5px]">
          <CalendarClock size={11} />
          Lịch chi tiết
        </div>
      ) : null}
    </div>
  );
}

function ScopeSummary({
  promotion,
  branchLookup,
}: {
  promotion: Promotion;
  branchLookup: Map<string, string>;
}) {
  const branches = promotion.branchIds?.length
    ? promotion.branchIds
        .map((id) => branchLookup.get(id) ?? id)
        .slice(0, 2)
        .join(', ')
    : 'Toàn bộ chi nhánh';
  const groups = promotion.customerGroupIds?.length
    ? `${promotion.customerGroupIds.length} nhóm khách`
    : 'Mọi khách hàng';
  return (
    <div className="max-w-[180px] space-y-0.5 text-[11.5px] leading-tight">
      <div className="text-foreground-base truncate">{branches}</div>
      <div className="text-foreground-muted truncate">{groups}</div>
    </div>
  );
}

function RewardSummary({ promotion }: { promotion: Promotion }) {
  const reward = promotion.reward as any;
  const conditions = promotion.conditions as any;
  if (reward?.type === 'FREE_ITEM') {
    return (
      <span className="text-foreground-base text-[12px] font-medium">
        Tặng {reward.quantity ?? 1}{' '}
        {reward.description || reward.productId || reward.serviceId || 'quà'}
      </span>
    );
  }
  const value =
    reward?.type === 'PERCENT_OFF' ? `${reward.value ?? 0}%` : `${money(reward?.value)}đ`;
  return (
    <div className="space-y-0.5 text-[12px] leading-tight">
      <div className="text-foreground-base font-semibold tabular-nums">
        {value}{' '}
        <span className="text-foreground-muted font-normal">({reward?.scope ?? 'ORDER'})</span>
      </div>
      {reward?.maxDiscount || conditions?.minOrderSubtotal ? (
        <div className="text-foreground-muted text-[11px] tabular-nums">
          {reward?.maxDiscount ? `Tối đa ${money(reward.maxDiscount)}đ` : ''}
          {reward?.maxDiscount && conditions?.minOrderSubtotal ? ' · ' : ''}
          {conditions?.minOrderSubtotal ? `Đơn từ ${money(conditions.minOrderSubtotal)}đ` : ''}
        </div>
      ) : null}
    </div>
  );
}

function formatDateTime(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

function PromotionFormModal({
  mode,
  promotion,
  branches,
  customerGroups,
  isSaving,
  onClose,
  onSubmit,
}: {
  mode: FormMode;
  promotion?: Promotion;
  branches: BranchOption[];
  customerGroups: CustomerGroupOption[];
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: PromotionPayload) => void;
}) {
  const [form, setForm] = useState<PromotionFormState>(() =>
    promotion ? formFromPromotion(promotion) : defaultForm(),
  );
  const setField = <K extends keyof PromotionFormState>(key: K, value: PromotionFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const canSubmit = form.code.trim().length > 0 && form.name.trim().length > 0;

  return (
    <AppDialog
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={mode === 'edit' ? 'Cập nhật chương trình khuyến mãi' : 'Tạo chương trình khuyến mãi'}
      description="Thiết lập điều kiện áp dụng, hình thức ưu đãi và giới hạn ngân sách."
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <BadgePercent size={18} />
        </div>
      }
      maxWidth="3xl"
      contentClassName="max-w-5xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Bỏ qua
          </button>
          <button
            type="button"
            disabled={!canSubmit || isSaving}
            onClick={() => onSubmit(buildPromotionPayload(form))}
            className={uiButtonPrimaryClass}
          >
            {isSaving ? 'Đang lưu...' : 'Lưu chương trình'}
          </button>
        </>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          <FormSection title="Thông tin chung">
            <FormGrid cols={2}>
              <TextField
                label="Mã khuyến mãi"
                required
                value={form.code}
                onChange={(value) => setField('code', value.toUpperCase())}
              />
              <TextField
                label="Tên chương trình"
                required
                value={form.name}
                onChange={(value) => setField('name', value)}
              />
              <SelectField
                label="Loại"
                value={form.type}
                onChange={(value) => setField('type', value)}
              >
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Trạng thái"
                value={form.status}
                onChange={(value) => setField('status', value)}
              >
                <option value="DRAFT">Nháp</option>
                <option value="ACTIVE">Đang kích hoạt</option>
                <option value="PAUSED">Tạm dừng</option>
              </SelectField>
              <TextField
                label="Ưu tiên"
                type="number"
                value={form.priority}
                onChange={(value) => setField('priority', value)}
              />
              <TextField
                label="Mô tả"
                value={form.description}
                onChange={(value) => setField('description', value)}
                className="md:col-span-2"
              />
            </FormGrid>
          </FormSection>

          <FormSection title="Thời gian hiệu lực">
            <div className="space-y-3">
              <FormGrid cols={2}>
                <TextField
                  label="Ngày bắt đầu"
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(value) => setField('startsAt', value)}
                />
                <TextField
                  label="Ngày kết thúc"
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={(value) => setField('endsAt', value)}
                  disabled={form.noEndDate}
                />
              </FormGrid>
              <div className="flex flex-wrap gap-4">
                <CheckLine
                  label="Không cần ngày kết thúc"
                  checked={form.noEndDate}
                  onChange={(checked) => setField('noEndDate', checked)}
                />
                <CheckLine
                  label="Lịch áp dụng nâng cao"
                  checked={form.useAdvancedSchedule}
                  onChange={(checked) => setField('useAdvancedSchedule', checked)}
                />
              </div>
              {form.useAdvancedSchedule ? (
                <div className="border-border bg-background-base space-y-3 rounded-lg border p-3.5">
                  <FormGrid cols={2}>
                    <TextField
                      label="Tháng áp dụng"
                      placeholder="Ví dụ: 1, 5, 12"
                      value={form.scheduleMonths}
                      onChange={(value) => setField('scheduleMonths', value)}
                    />
                    <TextField
                      label="Ngày trong tháng"
                      placeholder="Ví dụ: 1, 15, 30"
                      value={form.scheduleMonthDays}
                      onChange={(value) => setField('scheduleMonthDays', value)}
                    />
                  </FormGrid>
                  <div>
                    <span className="text-foreground-secondary mb-1.5 block text-[12.5px] font-semibold">
                      Thứ áp dụng
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((day) => (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() =>
                            setField(
                              'scheduleWeekdays',
                              form.scheduleWeekdays.includes(day.value)
                                ? form.scheduleWeekdays.filter((item) => item !== day.value)
                                : [...form.scheduleWeekdays, day.value],
                            )
                          }
                          className={cn(
                            'h-8 rounded-md border px-2.5 text-[12.5px] font-semibold transition-colors',
                            form.scheduleWeekdays.includes(day.value)
                              ? 'border-primary-500 bg-primary-500/12 text-primary-700 dark:text-primary-300'
                              : 'border-input-border bg-input text-foreground-muted hover:text-foreground-base',
                          )}
                        >
                          {day.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <FormGrid cols={2}>
                    <TextField
                      label="Giờ bắt đầu"
                      type="time"
                      value={form.scheduleStartTime}
                      onChange={(value) => setField('scheduleStartTime', value)}
                    />
                    <TextField
                      label="Giờ kết thúc"
                      type="time"
                      value={form.scheduleEndTime}
                      onChange={(value) => setField('scheduleEndTime', value)}
                    />
                  </FormGrid>
                </div>
              ) : null}
            </div>
          </FormSection>

          <FormSection title="Phạm vi áp dụng">
            <div className="space-y-3.5">
              <FormGrid cols={2}>
                <CheckList
                  title="Chi nhánh áp dụng"
                  allLabel="Áp dụng toàn bộ chi nhánh"
                  allChecked={form.allBranches}
                  onAllChange={(checked) => setField('allBranches', checked)}
                  options={branches.map((branch) => ({ id: branch.id, label: branch.name }))}
                  selectedIds={form.branchIds}
                  onSelectedChange={(ids) => setField('branchIds', ids)}
                />
                <CheckList
                  title="Đối tượng khách hàng"
                  allLabel="Áp dụng toàn bộ khách hàng"
                  allChecked={form.allCustomerGroups}
                  onAllChange={(checked) => setField('allCustomerGroups', checked)}
                  options={customerGroups.map((group) => ({ id: group.id, label: group.name }))}
                  selectedIds={form.customerGroupIds}
                  onSelectedChange={(ids) => setField('customerGroupIds', ids)}
                />
              </FormGrid>
              <FormGrid cols={3}>
                <SelectField
                  label="Hạng khách"
                  value={form.customerTier}
                  onChange={(value) => setField('customerTier', value)}
                >
                  <option value="">Tất cả hạng</option>
                  <option value="BRONZE">Bronze</option>
                  <option value="SILVER">Silver</option>
                  <option value="GOLD">Gold</option>
                  <option value="PLATINUM">Platinum</option>
                </SelectField>
                <MoneyField
                  label="Đơn tối thiểu"
                  value={form.minOrderSubtotal}
                  onChange={(value) => setField('minOrderSubtotal', value)}
                />
                <TextField
                  label="Danh mục áp dụng"
                  placeholder="food, toy, grooming"
                  value={form.categories}
                  onChange={(value) => setField('categories', value)}
                />
                <TextField
                  label="Product IDs"
                  placeholder="Cách nhau bằng dấu phẩy"
                  value={form.productIds}
                  onChange={(value) => setField('productIds', value)}
                />
                <TextField
                  label="Service IDs"
                  placeholder="Cách nhau bằng dấu phẩy"
                  value={form.serviceIds}
                  onChange={(value) => setField('serviceIds', value)}
                />
              </FormGrid>
            </div>
          </FormSection>

          <FormSection title="Hình thức khuyến mãi">
            <div className="space-y-3">
              {form.type === 'BUY_X_GET_Y' ? (
                <FormGrid cols={2}>
                  <TextField
                    label="Mua sản phẩm IDs"
                    placeholder="Cách nhau bằng dấu phẩy"
                    value={form.buyProductIds}
                    onChange={(value) => setField('buyProductIds', value)}
                  />
                  <TextField
                    label="Số lượng mua từ"
                    type="number"
                    value={form.buyQuantity}
                    onChange={(value) => setField('buyQuantity', value)}
                  />
                  <TextField
                    label="Tặng product ID"
                    value={form.giftProductId}
                    onChange={(value) => setField('giftProductId', value)}
                  />
                  <TextField
                    label="Hoặc service ID"
                    value={form.giftServiceId}
                    onChange={(value) => setField('giftServiceId', value)}
                  />
                  <TextField
                    label="Tên quà tặng"
                    value={form.giftDescription}
                    onChange={(value) => setField('giftDescription', value)}
                  />
                  <TextField
                    label="Số lượng tặng"
                    type="number"
                    value={form.giftQuantity}
                    onChange={(value) => setField('giftQuantity', value)}
                  />
                  <MoneyField
                    label="Giá trị tham chiếu"
                    value={form.giftUnitPrice}
                    onChange={(value) => setField('giftUnitPrice', value)}
                  />
                </FormGrid>
              ) : (
                <FormGrid cols={2}>
                  <SelectField
                    label="Khuyến mãi theo"
                    value={form.rewardScope}
                    onChange={(value) => setField('rewardScope', value)}
                  >
                    <option value="ORDER">Hóa đơn</option>
                    <option value="ITEM">Dòng hàng</option>
                    <option value="PRODUCT">Sản phẩm</option>
                    <option value="SERVICE">Dịch vụ</option>
                    <option value="CATEGORY">Danh mục</option>
                  </SelectField>
                  <SelectField
                    label="Hình thức khuyến mãi"
                    value={form.rewardType}
                    onChange={(value) => setField('rewardType', value)}
                  >
                    <option value="PERCENT_OFF">Giảm theo %</option>
                    <option value="AMOUNT_OFF">Giảm số tiền</option>
                  </SelectField>
                  {form.rewardType === 'PERCENT_OFF' ? (
                    <TextField
                      label="Giảm giá (%)"
                      type="number"
                      value={form.rewardValue}
                      onChange={(value) => setField('rewardValue', value)}
                    />
                  ) : (
                    <MoneyField
                      label="Giảm giá (VND)"
                      value={form.rewardValue}
                      onChange={(value) => setField('rewardValue', value)}
                    />
                  )}
                  <MoneyField
                    label="Giảm tối đa"
                    value={form.maxDiscount}
                    onChange={(value) => setField('maxDiscount', value)}
                    disabled={form.rewardType !== 'PERCENT_OFF'}
                  />
                </FormGrid>
              )}
              {form.type === 'BIRTHDAY' ? (
                <FormGrid cols={2}>
                  <SelectField
                    label="Áp dụng sinh nhật"
                    value={form.birthdayTarget}
                    onChange={(value) => setField('birthdayTarget', value)}
                  >
                    <option value="CUSTOMER">Khách hàng</option>
                    <option value="PET">Thú cưng</option>
                    <option value="CUSTOMER_OR_PET">Khách hàng hoặc thú cưng</option>
                  </SelectField>
                  <TextField
                    label="Cửa sổ ngày sinh nhật"
                    type="number"
                    value={form.birthdayWindowDays}
                    onChange={(value) => setField('birthdayWindowDays', value)}
                  />
                </FormGrid>
              ) : null}
            </div>
          </FormSection>
        </div>

        <aside className="min-w-0 space-y-4">
          <FormSection title="Giới hạn">
            <div className="space-y-3">
              <CheckLine
                label="Cho phép cộng dồn khuyến mãi"
                checked={form.allowStacking}
                onChange={(checked) => setField('allowStacking', checked)}
              />
              <TextField
                label="Giới hạn lượt dùng"
                type="number"
                value={form.usageLimit}
                onChange={(value) => setField('usageLimit', value)}
              />
              <MoneyField
                label="Ngân sách tối đa"
                value={form.budgetLimit}
                onChange={(value) => setField('budgetLimit', value)}
              />
            </div>
          </FormSection>

          <FormSection title="Voucher">
            <div className="space-y-3">
              <CheckLine
                label="Tạo lô mã voucher sau khi lưu"
                checked={form.createVoucherBatch}
                onChange={(checked) => setField('createVoucherBatch', checked)}
                disabled={form.type !== 'VOUCHER'}
              />
              <div
                className={
                  form.createVoucherBatch && form.type === 'VOUCHER'
                    ? 'space-y-3'
                    : 'pointer-events-none space-y-3 opacity-50'
                }
              >
                <TextField
                  label="Tên lô voucher"
                  value={form.voucherBatchName}
                  onChange={(value) => setField('voucherBatchName', value)}
                />
                <TextField
                  label="Tiền tố mã"
                  value={form.voucherPrefix}
                  onChange={(value) => setField('voucherPrefix', value.toUpperCase())}
                />
                <TextField
                  label="Số lượng mã"
                  type="number"
                  value={form.voucherQuantity}
                  onChange={(value) => setField('voucherQuantity', value)}
                />
                <TextField
                  label="Số lần dùng mỗi mã"
                  type="number"
                  value={form.voucherUsageLimitPerCode}
                  onChange={(value) => setField('voucherUsageLimitPerCode', value)}
                />
                <TextField
                  label="Hạn voucher"
                  type="datetime-local"
                  value={form.voucherExpiresAt}
                  onChange={(value) => setField('voucherExpiresAt', value)}
                />
              </div>
            </div>
          </FormSection>
        </aside>
      </div>
    </AppDialog>
  );
}

function TextField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  disabled,
  required,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}) {
  return (
    <FormField label={label} required={required} className={className}>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={uiInputClass}
      />
    </FormField>
  );
}

function MoneyField({
  label,
  value,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <FormField label={label} className={className}>
      <div className="relative">
        <input
          type="text"
          inputMode="numeric"
          value={formatMoneyInput(value)}
          disabled={disabled}
          onChange={(event) => onChange(normalizeMoneyInput(event.target.value))}
          className={cn(uiInputClass, 'pr-12 tabular-nums')}
        />
        <span className="text-foreground-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold">
          VND
        </span>
      </div>
    </FormField>
  );
}

function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <FormField label={label}>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={uiSelectClass}
      >
        {children}
      </select>
    </FormField>
  );
}

function CheckLine({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'text-foreground-base flex items-center gap-2 text-[13px]',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="border-input-border accent-primary-600 h-4 w-4 rounded"
      />
      <span>{label}</span>
    </label>
  );
}

function CheckList({
  title,
  allLabel,
  allChecked,
  onAllChange,
  options,
  selectedIds,
  onSelectedChange,
}: {
  title: string;
  allLabel: string;
  allChecked: boolean;
  onAllChange: (checked: boolean) => void;
  options: Array<{ id: string; label: string }>;
  selectedIds: string[];
  onSelectedChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const filteredOptions = options.filter((option) =>
    option.label.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="border-border bg-background-base rounded-lg border p-3">
      <div className="text-foreground-base text-[12.5px] font-semibold">{title}</div>
      <div className="mt-2 space-y-2">
        <CheckLine label={allLabel} checked={allChecked} onChange={onAllChange} />
        {!allChecked ? (
          <>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm nhanh..."
              className={cn(uiInputClass, 'h-8 text-[12.5px]')}
            />
            <div className="custom-scrollbar max-h-36 space-y-1.5 overflow-auto pr-1">
              {filteredOptions.map((option) => (
                <CheckLine
                  key={option.id}
                  label={option.label}
                  checked={selectedIds.includes(option.id)}
                  onChange={(checked) =>
                    onSelectedChange(
                      checked
                        ? [...selectedIds, option.id]
                        : selectedIds.filter((id) => id !== option.id),
                    )
                  }
                />
              ))}
              {filteredOptions.length === 0 ? (
                <div className="text-foreground-muted text-[12px]">Không có dữ liệu.</div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
