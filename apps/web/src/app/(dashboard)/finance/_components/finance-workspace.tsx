'use client';

import dynamic from 'next/dynamic';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Banknote,
  Pin,
  PinOff,
  Paperclip,
  Trash2,
  Wallet,
  WalletCards,
} from 'lucide-react';
import {
  DataListShell,
  DataListToolbar,
  DataListFilterPanel,
  DataListColumnPanel,
  DataListTable,
  DataListPagination,
  DataListBulkBar,
  TableCheckbox,
  filterInputClass,
  filterSelectClass,
  toolbarSelectClass,
  useDataListCore,
  useDataListSelection,
} from '@petshop/ui/data-list';
import { financeApi, type FinanceTransaction } from '@/lib/api/finance.api';
import { settingsApi } from '@/lib/api/settings.api';
import { buildFinanceVoucherHref } from '@/lib/finance-routes';
import { toast } from 'sonner';
import { useAuthorization } from '@/hooks/useAuthorization';
import { SourceBadge, TransactionBadge } from './finance-badges';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { PAYMENT_METHOD_TYPE_LABELS } from '@/lib/payment-methods';

function FinanceTabSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="border-border bg-background-secondary h-20 animate-pulse rounded-xl border"
          />
        ))}
      </div>
      <div className="border-border bg-background-secondary min-h-[260px] flex-1 animate-pulse rounded-xl border" />
    </div>
  );
}

const BankTransactionsTab = dynamic(
  () => import('./bank-transactions-tab').then((mod) => ({ default: mod.BankTransactionsTab })),
  { loading: () => <FinanceTabSkeleton /> },
);
const CashShiftsTab = dynamic(
  () => import('./cash-shifts-tab').then((mod) => ({ default: mod.CashShiftsTab })),
  { loading: () => <FinanceTabSkeleton /> },
);
const CashVaultTab = dynamic(
  () => import('./cash-vault-tab').then((mod) => ({ default: mod.CashVaultTab })),
  { loading: () => <FinanceTabSkeleton /> },
);
const CreateTransactionModal = dynamic(
  () =>
    import('./create-transaction-modal').then((mod) => ({ default: mod.CreateTransactionModal })),
  { ssr: false },
);
const FinanceReceiptReconciliationModal = dynamic(
  () =>
    import('./finance-receipt-reconciliation-modal').then((mod) => ({
      default: mod.FinanceReceiptReconciliationModal,
    })),
  { ssr: false },
);

type DisplayColumnId =
  | 'voucher'
  | 'tags'
  | 'date'
  | 'createdAt'
  | 'updatedAt'
  | 'type'
  | 'payer'
  | 'creator'
  | 'branch'
  | 'paymentMethod'
  | 'amount'
  | 'category'
  | 'description'
  | 'ref'
  | 'notes'
  | 'source';
type PinFilterId = 'type' | 'branch' | 'paymentMethod';
type TransactionWindowMode = 'create' | 'view' | 'edit';
type TransactionWindowState = {
  mode: TransactionWindowMode;
  transaction: FinanceTransaction | null;
  initialType?: 'INCOME' | 'EXPENSE';
};
type FinanceViewTab = 'cashbook' | 'bank-transactions' | 'cash-shifts' | 'cash-vault';

const COLUMN_OPTIONS: Array<{
  id: DisplayColumnId;
  label: string;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
}> = [
  { id: 'voucher', label: 'Mã phiếu', minWidth: 'min-w-[110px]' },
  { id: 'tags', label: 'Thông tin thêm', width: 'w-40' },
  { id: 'date', label: 'Thời gian giao dịch', minWidth: 'min-w-[140px]' },
  { id: 'createdAt', label: 'Thời gian tạo', minWidth: 'min-w-[140px]' },
  { id: 'updatedAt', label: 'Cập nhật', width: 'w-36' },
  { id: 'type', label: 'Loại', width: 'w-24' },
  { id: 'payer', label: 'Người nộp/nhận', minWidth: 'min-w-[180px]' },
  { id: 'creator', label: 'Người tạo', minWidth: 'min-w-[160px]' },
  { id: 'branch', label: 'Chi nhánh', minWidth: 'min-w-[140px]' },
  { id: 'paymentMethod', label: 'Thanh toán', width: 'w-32' },
  { id: 'amount', label: 'Số tiền', width: 'w-36', align: 'right' },
  { id: 'category', label: 'Danh mục', minWidth: 'min-w-[160px]' },
  { id: 'description', label: 'Mô tả', minWidth: 'min-w-[200px]' },
  { id: 'ref', label: 'Mã liên quan', minWidth: 'min-w-[140px]' },
  { id: 'notes', label: 'Tham chiếu CK', minWidth: 'min-w-[160px]' },
  { id: 'source', label: 'Nguồn', width: 'w-36' },
];

function todayString() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function firstDayOfMonth() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
}

function isValidDateInput(value: string | null | undefined) {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function getTransactionPaymentLabel(transaction: FinanceTransaction) {
  const accountLabel = transaction.paymentAccountLabel?.trim();
  if (accountLabel) return accountLabel;
  const method = transaction.paymentMethod?.trim();
  if (!method) return '-';
  return PAYMENT_METHOD_TYPE_LABELS[method as keyof typeof PAYMENT_METHOD_TYPE_LABELS] ?? method;
}

function formatCurrency(value: number) {
  return value.toLocaleString('vi-VN');
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('vi-VN');
}

function getVoucherFromLocation() {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('voucher');
}

function getLocationSearchParam(key: string, fallback = '') {
  if (typeof window === 'undefined') return fallback;
  return new URLSearchParams(window.location.search).get(key) ?? fallback;
}

export function FinanceWorkspace() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission, isLoading: isAuthLoading, isSuperAdmin } = useAuthorization();
  const canReadCashbook = hasPermission('report.cashbook');
  const canManagePayment = hasPermission('settings.payment.manage');
  const canReadBankTransactions = canReadCashbook || canManagePayment;

  const [voucherParam, setVoucherParam] = useState<string | null>(() => getVoucherFromLocation());

  const [search, setSearch] = useState(() => getLocationSearchParam('search'));
  const [activeTab, setActiveTab] = useState<FinanceViewTab>(() => {
    const tab = getLocationSearchParam('tab');
    if (!canReadCashbook && canReadBankTransactions) return 'bank-transactions';
    if (
      tab === 'bank-transactions' ||
      tab === 'cash-shifts' ||
      tab === 'cash-vault' ||
      tab === 'cashbook'
    )
      return tab;
    return 'cashbook';
  });
  const deferredSearch = useDeferredValue(search);
  const [type, setType] = useState<'ALL' | 'INCOME' | 'EXPENSE'>(() => {
    const t = getLocationSearchParam('type');
    return t === 'INCOME' || t === 'EXPENSE' ? t : 'ALL';
  });
  const [branchId, setBranchId] = useState(() => getLocationSearchParam('branchId'));
  const [paymentMethod, setPaymentMethod] = useState(() => getLocationSearchParam('paymentMethod'));
  const [dateFrom, setDateFrom] = useState(() => {
    const v = getLocationSearchParam('dateFrom');
    return isValidDateInput(v) ? v : firstDayOfMonth();
  });
  const [dateTo, setDateTo] = useState(() => {
    const v = getLocationSearchParam('dateTo');
    return isValidDateInput(v) ? v : todayString();
  });
  const [page, setPage] = useState(() => {
    const v = Number(getLocationSearchParam('page', '1'));
    return Number.isFinite(v) && v > 0 ? v : 1;
  });
  const [pageSize, setPageSize] = useState(() => {
    const v = Number(getLocationSearchParam('limit', '20'));
    return Number.isFinite(v) && v > 0 ? v : 20;
  });
  const [transactionWindow, setTransactionWindow] = useState<TransactionWindowState | null>(null);
  const [compareTransaction, setCompareTransaction] = useState<FinanceTransaction | null>(null);

  useEffect(() => {
    const syncVoucherFromUrl = () => setVoucherParam(getVoucherFromLocation());
    window.addEventListener('popstate', syncVoucherFromUrl);
    return () => window.removeEventListener('popstate', syncVoucherFromUrl);
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadCashbook && !canReadBankTransactions) {
      window.location.replace('/dashboard');
    }
  }, [canReadBankTransactions, canReadCashbook, isAuthLoading]);

  useEffect(() => {
    if (isAuthLoading) return;
    // Khi đang xem voucher cụ thể (route /finance/[voucher]), không đồng bộ URL
    if (voucherParam) return;

    const nextParams = new URLSearchParams();

    if (activeTab === 'cashbook') nextParams.delete('tab');
    else nextParams.set('tab', activeTab);

    if (search.trim()) nextParams.set('search', search.trim());
    else nextParams.delete('search');

    if (type !== 'ALL') nextParams.set('type', type);
    else nextParams.delete('type');

    if (branchId) nextParams.set('branchId', branchId);
    else nextParams.delete('branchId');

    if (paymentMethod) nextParams.set('paymentMethod', paymentMethod);
    else nextParams.delete('paymentMethod');

    nextParams.set('dateFrom', dateFrom);
    nextParams.set('dateTo', dateTo);

    if (page > 1) nextParams.set('page', String(page));
    else nextParams.delete('page');

    if (pageSize !== 20) nextParams.set('limit', String(pageSize));
    else nextParams.delete('limit');

    const nextQuery = nextParams.toString();
    const currentQuery = window.location.search.slice(1);
    if (currentQuery !== nextQuery) {
      const nextUrl = nextQuery ? `/finance?${nextQuery}` : '/finance';
      router.replace(nextUrl);
    }
  }, [
    activeTab,
    branchId,
    dateFrom,
    dateTo,
    isAuthLoading,
    page,
    pageSize,
    paymentMethod,
    router,
    search,
    type,
    voucherParam,
  ]);

  useEffect(() => {
    if (!transactionWindow?.transaction) {
      setCompareTransaction(null);
    }
  }, [transactionWindow]);

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((column) => column.id),
    initialVisibleColumns: [
      'voucher',
      'amount',
      'createdAt',
      'date',
      'type',
      'payer',
      'creator',
      'branch',
      'paymentMethod',
      'category',
      'description',
      'ref',
      'notes',
    ],
    initialTopFilterVisibility: { type: true, branch: true, paymentMethod: true },
    storageKey: 'finance-workspace-list-v6',
  });

  const {
    orderedVisibleColumns,
    visibleColumns,
    columnOrder,
    draggingColumnId,
    columnSort,
    topFilterVisibility,
  } = dataListState;

  const financeQuery = useQuery({
    queryKey: [
      'finance',
      'transactions',
      deferredSearch,
      type,
      branchId,
      paymentMethod,
      dateFrom,
      dateTo,
      page,
      pageSize,
    ],
    queryFn: () =>
      financeApi.list({
        search: deferredSearch || undefined,
        type,
        branchId: branchId || undefined,
        paymentMethod: paymentMethod || undefined,
        dateFrom,
        dateTo,
        page,
        limit: pageSize,
        includeMeta: true,
      }),
  });

  const voucherTransactionQuery = useQuery({
    queryKey: ['finance', 'transaction', voucherParam],
    queryFn: () => financeApi.getByVoucher(voucherParam!),
    enabled: Boolean(voucherParam),
    retry: false,
    staleTime: 10_000,
  });

  const branchesQuery = useQuery({
    queryKey: ['settings', 'branches'],
    queryFn: settingsApi.getBranches,
    staleTime: 5 * 60 * 1000,
  });

  const deleteTransaction = useMutation({
    mutationFn: (id: string) => financeApi.remove(id),
    onSuccess: () => {
      toast.success('Đã xóa phiếu thu chi');
      queryClient.invalidateQueries({ queryKey: ['finance', 'transactions'] });
      setTransactionWindow(null);
      setCompareTransaction(null);
      setVoucherParam(null);
      router.push('/finance');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể xóa phiếu thu chi');
    },
  });

  const bulkDeleteTransactions = useMutation({
    mutationFn: (ids: string[]) => financeApi.bulkRemove(ids),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0)
        toast.success(`Đã xóa ${result.deletedIds.length} phiếu thu chi`);
      if (result.blocked.length > 0)
        toast.error(`${result.blocked.length} phiếu thu chi không thể xóa`);
      queryClient.invalidateQueries({ queryKey: ['finance', 'transactions'] });
      selection.clearSelection();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể xóa hàng loạt phiếu thu chi');
    },
  });

  const financeData = financeQuery.data;
  const transactions = useMemo(() => financeData?.transactions ?? [], [financeData?.transactions]);
  const meta = financeData?.meta;
  const total = financeData?.total ?? 0;
  const totalPages = financeData?.totalPages ?? 1;
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(total, rangeStart + transactions.length - 1);
  const rowIds = useMemo(() => transactions.map((transaction) => transaction.id), [transactions]);
  const selection = useDataListSelection(rowIds);
  const visibleColumnsForTable = orderedVisibleColumns
    .map((columnId) => COLUMN_OPTIONS.find((column) => column.id === columnId)!)
    .filter(Boolean);

  const handleChangeTab = (nextTab: FinanceViewTab) => {
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams();
    if (nextTab !== 'cashbook') nextParams.set('tab', nextTab);
    const nextQuery = nextParams.toString();
    router.replace(nextQuery ? `/finance?${nextQuery}` : '/finance');
  };

  const clearFilters = () => {
    setSearch('');
    setType('ALL');
    setBranchId('');
    setPaymentMethod('');
    setDateFrom(firstDayOfMonth());
    setDateTo(todayString());
    setPage(1);
  };

  const closeTransactionWindow = () => {
    setTransactionWindow(null);
    setCompareTransaction(null);
    setVoucherParam(null);

    router.push('/finance');
  };

  const handleCreateClick = (initialType: 'INCOME' | 'EXPENSE') => {
    setTransactionWindow({ mode: 'create', transaction: null, initialType });
  };

  const handleSavedTransaction = (savedTransaction: FinanceTransaction) => {
    setTransactionWindow((current) =>
      current ? { mode: 'view', transaction: savedTransaction } : current,
    );
    setCompareTransaction((current) =>
      current?.id === savedTransaction.id ? savedTransaction : current,
    );
  };

  const handleOpenTransaction = (transaction: FinanceTransaction) => {
    router.push(`/finance?voucher=${encodeURIComponent(transaction.voucherNumber)}`);
    setVoucherParam(transaction.voucherNumber);
    setTransactionWindow({ mode: 'view', transaction });
  };

  const handleOpenCompare = () => {
    if (!transactionWindow?.transaction) return;
    setCompareTransaction(transactionWindow.transaction);
  };

  const handleDeleteClick = async (transaction: FinanceTransaction) => {
    if (!transaction.canDelete || deleteTransaction.isPending) {
      return;
    }

    const confirmed = await confirmDialog(`Xóa phiếu ${transaction.voucherNumber}?`);
    if (!confirmed) {
      return;
    }

    deleteTransaction.mutate(transaction.id);
  };

  const extractTraceTags = (transaction: FinanceTransaction) =>
    (transaction.tags ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0 && item !== 'POS_ORDER' && item !== 'FINANCE_DEMO');

  useEffect(() => {
    if (!voucherParam || !voucherTransactionQuery.data) return;

    setTransactionWindow((current) => {
      if (current?.mode === 'edit' && current.transaction?.id === voucherTransactionQuery.data.id) {
        return current;
      }

      return {
        mode: 'view',
        transaction: voucherTransactionQuery.data,
      };
    });
  }, [voucherParam, voucherTransactionQuery.data]);

  useEffect(() => {
    if (!voucherParam || !voucherTransactionQuery.error) return;

    toast.error('Không tìm thấy phiếu thu chi theo số chứng từ');
    setTransactionWindow(null);
    setCompareTransaction(null);
    setVoucherParam(null);

    router.push('/finance');
  }, [voucherParam, voucherTransactionQuery.error, router]);

  const financeTabs = useMemo<PageTabItem[]>(() => {
    const items: PageTabItem[] = [];
    if (canReadCashbook) items.push({ id: 'cashbook', label: 'Sổ quỹ', icon: Wallet });
    if (canReadBankTransactions)
      items.push({ id: 'bank-transactions', label: 'Sổ chuyển khoản', icon: ArrowLeftRight });
    if (canReadCashbook) items.push({ id: 'cash-shifts', label: 'Sổ tiền mặt', icon: Banknote });
    if (canReadCashbook) items.push({ id: 'cash-vault', label: 'Két tiền', icon: WalletCards });
    return items;
  }, [canReadBankTransactions, canReadCashbook]);

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadCashbook && !canReadBankTransactions) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  return (
    <>
      <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
        <PageTabs
          tabs={financeTabs}
          activeTab={activeTab}
          onChange={(tabId) => handleChangeTab(tabId as FinanceViewTab)}
        />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
          {activeTab === 'bank-transactions' && canReadBankTransactions ? (
            <BankTransactionsTab canManagePayment={canManagePayment} />
          ) : null}
          {activeTab === 'cash-shifts' && canReadCashbook ? <CashShiftsTab /> : null}
          {activeTab === 'cash-vault' && canReadCashbook ? <CashVaultTab /> : null}
          {activeTab === 'cashbook' && canReadCashbook ? (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
                {[
                  {
                    label: 'Số dư đầu kỳ',
                    value: financeData?.openingBalance ?? 0,
                    tone: 'text-foreground-base',
                  },
                  {
                    label: 'Tổng thu',
                    value: financeData?.totalIncome ?? 0,
                    tone: 'text-emerald-600 dark:text-emerald-400',
                  },
                  {
                    label: 'Tổng chi',
                    value: financeData?.totalExpense ?? 0,
                    tone: 'text-rose-600 dark:text-rose-400',
                  },
                  {
                    label: 'Tồn cuối kỳ',
                    value: financeData?.closingBalance ?? 0,
                    tone: 'text-sky-600 dark:text-sky-400',
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="border-border bg-background-secondary min-w-0 rounded-xl border p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                  >
                    <p className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
                      {card.label}
                    </p>
                    <p
                      className={`mt-1.5 truncate text-lg font-bold tabular-nums sm:text-xl ${card.tone}`}
                    >
                      {formatCurrency(card.value)}
                    </p>
                  </div>
                ))}
              </div>

              <DataListShell className="flex-1">
                <DataListToolbar
                  searchValue={search}
                  onSearchChange={(value) => {
                    setSearch(value);
                    setPage(1);
                  }}
                  searchPlaceholder="Tìm mã phiếu, tham chiếu, tên người nộp/nhận..."
                  showFilterToggle={true}
                  showColumnToggle={true}
                  filterSlot={
                    <>
                      {topFilterVisibility.type ? (
                        <select
                          value={type}
                          onChange={(event) => {
                            setType(event.target.value as 'ALL' | 'INCOME' | 'EXPENSE');
                            setPage(1);
                          }}
                          className={toolbarSelectClass}
                        >
                          <option value="ALL">Tất cả</option>
                          <option value="INCOME">Phiếu thu</option>
                          <option value="EXPENSE">Phiếu chi</option>
                        </select>
                      ) : null}
                      {topFilterVisibility.branch ? (
                        <select
                          value={branchId}
                          onChange={(event) => {
                            setBranchId(event.target.value);
                            setPage(1);
                          }}
                          className={toolbarSelectClass}
                        >
                          <option value="">Tất cả chi nhánh</option>
                          {(meta?.branches ?? []).map((branch) => (
                            <option key={branch.id} value={branch.id}>
                              {branch.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {topFilterVisibility.paymentMethod ? (
                        <select
                          value={paymentMethod}
                          onChange={(event) => {
                            setPaymentMethod(event.target.value);
                            setPage(1);
                          }}
                          className={toolbarSelectClass}
                        >
                          <option value="">Mọi hình thức</option>
                          {(meta?.paymentMethods ?? []).map((method) => (
                            <option key={method.value} value={method.value}>
                              {method.label}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </>
                  }
                  columnPanelContent={
                    <DataListColumnPanel
                      columns={COLUMN_OPTIONS}
                      columnOrder={columnOrder}
                      visibleColumns={visibleColumns}
                      sortInfo={columnSort}
                      draggingColumnId={draggingColumnId}
                      onToggle={(columnId) =>
                        dataListState.toggleColumn(columnId as DisplayColumnId)
                      }
                      onReorder={(sourceId, targetId) =>
                        dataListState.reorderColumn(
                          sourceId as DisplayColumnId,
                          targetId as DisplayColumnId,
                        )
                      }
                      onDragStart={(columnId) =>
                        dataListState.setDraggingColumnId(columnId as DisplayColumnId)
                      }
                      onDragEnd={() => dataListState.setDraggingColumnId(null)}
                    />
                  }
                  extraActions={
                    <>
                      <button
                        type="button"
                        onClick={() => handleCreateClick('INCOME')}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3 text-[12.5px] font-semibold text-sky-700 transition-colors hover:border-sky-400 hover:bg-sky-100 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300"
                      >
                        + Phiếu Thu
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCreateClick('EXPENSE')}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-300 bg-rose-50 px-3 text-[12.5px] font-semibold text-rose-700 transition-colors hover:border-rose-400 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
                      >
                        + Phiếu Chi
                      </button>
                    </>
                  }
                />

                <DataListFilterPanel onClearAll={clearFilters}>
                  <label className="space-y-2">
                    <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
                      <span>Loại phiếu</span>
                      <button
                        type="button"
                        onClick={() => dataListState.toggleTopFilterVisibility('type')}
                        className="text-foreground-muted hover:text-foreground"
                      >
                        {topFilterVisibility.type ? <Pin size={14} /> : <PinOff size={14} />}
                      </button>
                    </span>
                    <select
                      value={type}
                      onChange={(event) => {
                        setType(event.target.value as 'ALL' | 'INCOME' | 'EXPENSE');
                        setPage(1);
                      }}
                      className={filterSelectClass}
                    >
                      <option value="ALL">Tất cả</option>
                      <option value="INCOME">Phiếu thu</option>
                      <option value="EXPENSE">Phiếu chi</option>
                    </select>
                  </label>

                  <label className="space-y-2">
                    <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
                      <span>Chi nhánh</span>
                      <button
                        type="button"
                        onClick={() => dataListState.toggleTopFilterVisibility('branch')}
                        className="text-foreground-muted hover:text-foreground"
                      >
                        {topFilterVisibility.branch ? <Pin size={14} /> : <PinOff size={14} />}
                      </button>
                    </span>
                    <select
                      value={branchId}
                      onChange={(event) => {
                        setBranchId(event.target.value);
                        setPage(1);
                      }}
                      className={filterSelectClass}
                    >
                      <option value="">Tất cả chi nhánh</option>
                      {(meta?.branches ?? []).map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-2">
                    <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
                      <span>Thanh toán</span>
                      <button
                        type="button"
                        onClick={() => dataListState.toggleTopFilterVisibility('paymentMethod')}
                        className="text-foreground-muted hover:text-foreground"
                      >
                        {topFilterVisibility.paymentMethod ? (
                          <Pin size={14} />
                        ) : (
                          <PinOff size={14} />
                        )}
                      </button>
                    </span>
                    <select
                      value={paymentMethod}
                      onChange={(event) => {
                        setPaymentMethod(event.target.value);
                        setPage(1);
                      }}
                      className={filterSelectClass}
                    >
                      <option value="">Mọi hình thức</option>
                      {(meta?.paymentMethods ?? []).map((method) => (
                        <option key={method.value} value={method.value}>
                          {method.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-2">
                    <span className="text-foreground-muted text-sm">Khoảng ngày</span>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input
                        type="date"
                        value={dateFrom}
                        onChange={(event) => {
                          setDateFrom(event.target.value);
                          setPage(1);
                        }}
                        className={filterInputClass}
                      />
                      <span className="text-foreground-muted">-</span>
                      <input
                        type="date"
                        value={dateTo}
                        onChange={(event) => {
                          setDateTo(event.target.value);
                          setPage(1);
                        }}
                        className={filterInputClass}
                      />
                    </div>
                  </label>
                </DataListFilterPanel>

                <DataListTable
                  columns={visibleColumnsForTable}
                  isLoading={financeQuery.isLoading}
                  isEmpty={!financeQuery.isLoading && transactions.length === 0}
                  emptyText="Chưa có giao dịch phù hợp trong kỳ này."
                  allSelected={selection.allVisibleSelected}
                  onSelectAll={selection.toggleSelectAllVisible}
                  footer={
                    <DataListPagination
                      page={page}
                      totalPages={totalPages}
                      pageSize={pageSize}
                      total={total}
                      rangeStart={rangeStart}
                      rangeEnd={rangeEnd}
                      onPageChange={setPage}
                      onPageSizeChange={(size) => {
                        setPageSize(size);
                        setPage(1);
                      }}
                      attachedToTable
                      totalItemText={
                        <>
                          Hiển thị <strong className="text-foreground px-1">{total}</strong> giao
                          dịch.
                        </>
                      }
                    />
                  }
                  bulkBar={
                    selection.selectedRowIds.size > 0 ? (
                      <DataListBulkBar
                        selectedCount={selection.selectedRowIds.size}
                        onClear={selection.clearSelection}
                      >
                        {isSuperAdmin() ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const ids = Array.from(selection.selectedRowIds);
                              if (await confirmDialog(`Xóa ${ids.length} phiếu thu chi đã chọn?`)) {
                                bulkDeleteTransactions.mutate(ids);
                              }
                            }}
                            disabled={bulkDeleteTransactions.isPending}
                            aria-label="Xóa DB"
                            title="Xóa DB"
                            className="border-error/20 bg-error/10 text-error hover:bg-error/20 inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50"
                          >
                            <Trash2 size={13} />
                          </button>
                        ) : (
                          <div className="text-foreground-muted px-4 text-sm">
                            Chọn thao tác hàng loạt
                          </div>
                        )}
                      </DataListBulkBar>
                    ) : null
                  }
                >
                  {transactions.map((transaction) => (
                    <tr
                      key={transaction.id}
                      onClick={() => handleOpenTransaction(transaction)}
                      className="border-border/70 hover:bg-background-tertiary/50 cursor-pointer border-b last:border-0"
                    >
                      <td className="px-4 py-2" onClick={(event) => event.stopPropagation()}>
                        <TableCheckbox
                          checked={selection.selectedRowIds.has(transaction.id)}
                          onCheckedChange={() => selection.toggleRowSelection(transaction.id)}
                        />
                      </td>

                      {orderedVisibleColumns.map((columnId) => {
                        const colDef = COLUMN_OPTIONS.find((c) => c.id === columnId);
                        return (
                          <td
                            key={`${transaction.id}:${columnId}`}
                            className={`text-foreground px-3 py-2 align-top text-[13px] ${colDef?.align === 'right' ? 'text-right' : colDef?.align === 'center' ? 'text-center' : ''}`}
                          >
                            {columnId === 'voucher' ? (
                              <a
                                href={buildFinanceVoucherHref(transaction.voucherNumber)}
                                onClick={(event) => {
                                  event.preventDefault();
                                  handleOpenTransaction(transaction);
                                  event.stopPropagation();
                                }}
                                className="text-foreground hover:text-primary-600 dark:hover:text-primary-400 inline-flex font-semibold transition-colors"
                              >
                                {transaction.voucherNumber}
                              </a>
                            ) : null}
                            {columnId === 'tags' ? (
                              <div className="flex flex-wrap gap-1">
                                {transaction.attachmentUrl && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400">
                                    <Paperclip size={10} /> Đính kèm
                                  </span>
                                )}
                                {extractTraceTags(transaction).length > 0 ? (
                                  <>
                                    {extractTraceTags(transaction)
                                      .slice(0, 2)
                                      .map((tag) => (
                                        <span
                                          key={tag}
                                          className="border-primary-500/25 bg-primary-500/10 text-primary-700 dark:text-primary-400 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium"
                                        >
                                          {tag}
                                        </span>
                                      ))}
                                  </>
                                ) : null}
                              </div>
                            ) : null}
                            {columnId === 'date' ? (
                              <div className="tabular-nums">
                                {new Date(transaction.date).toLocaleString('vi-VN', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </div>
                            ) : null}
                            {columnId === 'createdAt' ? (
                              <div className="text-foreground-muted tabular-nums">
                                {new Date(transaction.createdAt).toLocaleString('vi-VN', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </div>
                            ) : null}
                            {columnId === 'updatedAt' ? (
                              <div className="text-foreground-muted tabular-nums">
                                {new Date(transaction.updatedAt).toLocaleString('vi-VN', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </div>
                            ) : null}
                            {columnId === 'type' ? (
                              <TransactionBadge type={transaction.type} />
                            ) : null}
                            {columnId === 'payer' ? (
                              <span className="font-medium">
                                {transaction.payerName || 'Khách lẻ / Nội bộ'}
                              </span>
                            ) : null}
                            {columnId === 'creator' ? (
                              <span className="text-foreground-muted">
                                {transaction.createdBy?.name || '-'}
                              </span>
                            ) : null}
                            {columnId === 'branch' ? (
                              <span className="text-foreground-muted">
                                {transaction.branchName || 'Toàn hệ thống'}
                              </span>
                            ) : null}
                            {columnId === 'paymentMethod' ? (
                              <span>{getTransactionPaymentLabel(transaction)}</span>
                            ) : null}
                            {columnId === 'amount' ? (
                              <span
                                className={
                                  transaction.type === 'INCOME'
                                    ? 'font-semibold tabular-nums text-emerald-600 dark:text-emerald-400'
                                    : 'font-semibold tabular-nums text-rose-600 dark:text-rose-400'
                                }
                              >
                                {transaction.type === 'INCOME' ? '+' : '-'}
                                {formatCurrency(transaction.amount)}
                              </span>
                            ) : null}
                            {columnId === 'category' ? (
                              <span className="text-foreground">{transaction.category || '-'}</span>
                            ) : null}
                            {columnId === 'description' ? (
                              <div
                                className="text-foreground/80 max-w-[250px] truncate"
                                title={transaction.description}
                              >
                                {transaction.description || '-'}
                              </div>
                            ) : null}
                            {columnId === 'ref' ? (
                              transaction.refType === 'ORDER' && transaction.refId ? (
                                <Link
                                  href={`/orders/${transaction.refId}`}
                                  onClick={(e: any) => e.stopPropagation()}
                                  className="text-primary-600 dark:text-primary-400 font-medium transition-colors hover:underline"
                                >
                                  {transaction.refNumber || transaction.refId}
                                </Link>
                              ) : transaction.refType === 'STOCK_RECEIPT' && transaction.refId ? (
                                <Link
                                  href={`/inventory/receipts/${transaction.refId}`}
                                  onClick={(e: any) => e.stopPropagation()}
                                  className="text-primary-600 dark:text-primary-400 font-medium transition-colors hover:underline"
                                >
                                  {transaction.refNumber || transaction.refId}
                                </Link>
                              ) : (
                                <span>{transaction.refNumber || transaction.refType || '-'}</span>
                              )
                            ) : null}
                            {columnId === 'notes' ? (
                              <div
                                className="text-foreground-muted max-w-[200px] truncate"
                                title={transaction.notes ?? ''}
                              >
                                {transaction.notes || '-'}
                              </div>
                            ) : null}
                            {columnId === 'source' ? (
                              <SourceBadge source={transaction.source} />
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </DataListTable>
              </DataListShell>
            </>
          ) : null}
        </div>
      </div>

      {transactionWindow ? (
        <CreateTransactionModal
          branches={branchesQuery.data ?? []}
          mode={transactionWindow.mode}
          transaction={transactionWindow.transaction}
          initialType={transactionWindow.initialType}
          onClose={closeTransactionWindow}
          onDeleteRequest={() => {
            if (!transactionWindow.transaction) return;
            handleDeleteClick(transactionWindow.transaction);
          }}
          onEditRequest={() => {
            if (!transactionWindow.transaction) return;
            setTransactionWindow({ mode: 'edit', transaction: transactionWindow.transaction });
          }}
          onOpenCompare={handleOpenCompare}
          onSaved={handleSavedTransaction}
        />
      ) : null}
      <FinanceReceiptReconciliationModal
        transaction={compareTransaction}
        onClose={() => setCompareTransaction(null)}
      />
    </>
  );
}
