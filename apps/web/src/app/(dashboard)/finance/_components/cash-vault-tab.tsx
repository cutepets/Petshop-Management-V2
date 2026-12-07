'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownToLine, Banknote, RefreshCw, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { DataListShell, DataListTable } from '@petshop/ui/data-list';
import {
  shiftApi,
  type CashVaultBranchSummary,
  type CashVaultEntry,
  type CashVaultEntryType,
} from '@/lib/api/shift.api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useAuthStore } from '@/stores/auth.store';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

const DEFAULT_RESERVE_AMOUNT = 2_000_000;

function todayString() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function firstDayOfMonth() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
}

function formatCurrency(value: number | null | undefined) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(Number(value) || 0));
}

function formatDateTime(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('vi-VN');
}

function parseAmount(value: string) {
  const parsed = Number(value.replace(/\D/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function entryTypeLabel(type: CashVaultEntryType) {
  if (type === 'SHIFT_CLOSE') return 'Chốt ca';
  if (type === 'VAULT_COLLECTION') return 'Thu két';
  return 'Điều chỉnh';
}

function entryTypeClass(type: CashVaultEntryType) {
  if (type === 'SHIFT_CLOSE')
    return 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400';
  if (type === 'VAULT_COLLECTION')
    return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  return 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400';
}

function getBranchInitials(name?: string | null) {
  return (
    (name ?? 'CN')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'CN'
  );
}

type VaultCollectionModalProps = {
  branch: CashVaultBranchSummary | null;
  isOpen: boolean;
  onClose: () => void;
};

function VaultCollectionModal({ branch, isOpen, onClose }: VaultCollectionModalProps) {
  const queryClient = useQueryClient();
  const [actualCashBefore, setActualCashBefore] = useState('');
  const [targetReserveAmount, setTargetReserveAmount] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!isOpen || !branch) return;
    const currentCash = Math.round(branch.currentCashAmount || 0);
    const targetReserve = Math.round(branch.targetReserveAmount || DEFAULT_RESERVE_AMOUNT);
    setActualCashBefore(String(currentCash));
    setTargetReserveAmount(String(targetReserve));
    setAmount(String(Math.max(0, branch.pendingAmount || 0)));
    setNote('');
  }, [branch, isOpen]);

  const collectVault = useMutation({
    mutationFn: () => {
      if (!branch) throw new Error('Missing branch');
      return shiftApi.collectVault({
        branchId: branch.branchId,
        actualCashBefore: parseAmount(actualCashBefore),
        targetReserveAmount: parseAmount(targetReserveAmount),
        amount: parseAmount(amount),
        note,
      });
    },
    onSuccess: () => {
      toast.success('Đã ghi nhận thu tiền két');
      queryClient.invalidateQueries({ queryKey: ['finance', 'cash-vault'] });
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể thu tiền két');
    },
  });

  const beforeAmount = parseAmount(actualCashBefore);
  const reserveAmount = parseAmount(targetReserveAmount);
  const collectAmount = parseAmount(amount);
  const cashAfterAmount = Math.max(0, beforeAmount - collectAmount);
  const pendingAfterAmount = Math.max(0, (branch?.pendingAmount || 0) - collectAmount);
  const shortageAfterAmount = Math.max(0, reserveAmount - cashAfterAmount);

  return (
    <AppDialog
      open={isOpen && Boolean(branch)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Thu tiền két"
      description={branch?.branchName}
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <ArrowDownToLine size={17} />
        </div>
      }
      maxWidth="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            disabled={collectVault.isPending || collectAmount <= 0}
            onClick={() => collectVault.mutate()}
            className={uiButtonPrimaryClass}
          >
            <ArrowDownToLine size={15} />
            {collectVault.isPending ? 'Đang lưu...' : 'Thu tiền két'}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <FormGrid cols={2}>
          <FormField label="Tiền thực tế trong két">
            <input
              value={actualCashBefore ? formatCurrency(parseAmount(actualCashBefore)) : ''}
              onChange={(event) => setActualCashBefore(event.target.value)}
              className={cn(uiInputClass, 'text-right tabular-nums')}
            />
          </FormField>
          <FormField label="Tiền để lại két">
            <input
              value={targetReserveAmount ? formatCurrency(parseAmount(targetReserveAmount)) : ''}
              onChange={(event) => setTargetReserveAmount(event.target.value)}
              className={cn(uiInputClass, 'text-right tabular-nums')}
            />
          </FormField>
        </FormGrid>

        <FormField label="Số tiền thu">
          <input
            value={amount ? formatCurrency(parseAmount(amount)) : ''}
            onChange={(event) => setAmount(event.target.value)}
            className={cn(uiInputClass, 'text-right text-base font-bold tabular-nums')}
          />
        </FormField>

        <div className="border-border bg-background-base grid gap-1.5 rounded-xl border p-3 text-[13px]">
          <div className="flex justify-between">
            <span className="text-foreground-muted">Tiền còn lại sau thu</span>
            <strong className="text-foreground-base tabular-nums">
              {formatCurrency(cashAfterAmount)}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground-muted">Còn chờ thu sau thu</span>
            <strong className="tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(pendingAfterAmount)}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground-muted">Thiếu mức để lại</span>
            <strong
              className={`tabular-nums ${
                shortageAfterAmount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-foreground-base'
              }`}
            >
              {formatCurrency(shortageAfterAmount)}
            </strong>
          </div>
        </div>

        <FormField label="Ghi chú">
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            className={cn(uiTextareaClass, 'resize-none')}
            placeholder="Ví dụ: thu gộp 3 ngày, để lại 1.500.000 vì ca trước chi nhiều..."
          />
        </FormField>
      </div>
    </AppDialog>
  );
}

const VAULT_COLUMNS = [
  { id: 'time', label: 'Thời gian', minWidth: 'min-w-[160px]' },
  { id: 'type', label: 'Loại dòng', width: 'w-28' },
  { id: 'actor', label: 'Người thực hiện', minWidth: 'min-w-[130px]' },
  { id: 'before', label: 'Két trước', align: 'right' as const },
  { id: 'delta', label: 'Phát sinh', align: 'right' as const },
  { id: 'netCash', label: 'Bán được', align: 'right' as const },
  { id: 'reserveTopUp', label: 'Bù két', align: 'right' as const },
  { id: 'withdrawable', label: 'Thực rút', align: 'right' as const },
  { id: 'collected', label: 'Thu tiền', align: 'right' as const },
  { id: 'after', label: 'Két sau', align: 'right' as const },
  { id: 'pending', label: 'Chờ thu', align: 'right' as const },
  { id: 'shortage', label: 'Thiếu để lại', align: 'right' as const },
  { id: 'note', label: 'Ghi chú', minWidth: 'min-w-[200px]' },
];

export function CashVaultTab() {
  const activeBranchId = useAuthStore((state) => state.activeBranchId);
  const { allowedBranches, hasRole, isAdminOrManager } = useAuthorization();
  const canCollect = isAdminOrManager() || hasRole(['SUPER_ADMIN', 'ADMIN']);
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth());
  const [dateTo, setDateTo] = useState(todayString());
  const [selectedBranchId, setSelectedBranchId] = useState(
    activeBranchId ?? allowedBranches[0]?.id ?? '',
  );
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['finance', 'cash-vault', 'summary', dateFrom, dateTo],
    queryFn: () => shiftApi.vaultSummary({ dateFrom, dateTo }),
  });

  const branchSummaries = useMemo(
    () => summaryQuery.data?.branches ?? [],
    [summaryQuery.data?.branches],
  );

  useEffect(() => {
    if (selectedBranchId && branchSummaries.some((branch) => branch.branchId === selectedBranchId))
      return;
    const fallbackBranchId =
      branchSummaries.find((branch) => branch.branchId === activeBranchId)?.branchId ??
      branchSummaries[0]?.branchId ??
      activeBranchId ??
      allowedBranches[0]?.id ??
      '';
    setSelectedBranchId(fallbackBranchId);
  }, [activeBranchId, allowedBranches, branchSummaries, selectedBranchId]);

  const selectedBranch =
    branchSummaries.find((branch) => branch.branchId === selectedBranchId) ?? null;

  const ledgerQuery = useQuery({
    queryKey: ['finance', 'cash-vault', 'ledger', selectedBranchId, dateFrom, dateTo],
    queryFn: () =>
      shiftApi.vaultLedger({
        branchId: selectedBranchId,
        dateFrom,
        dateTo,
        limit: 100,
      }),
    enabled: Boolean(selectedBranchId),
  });

  const entries = useMemo(() => ledgerQuery.data?.entries ?? [], [ledgerQuery.data?.entries]);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            {
              label: 'Tiền trong két',
              value: summaryQuery.data?.totalCurrentCashAmount ?? 0,
              icon: WalletCards,
              tone: 'text-primary-600 dark:text-primary-400',
            },
            {
              label: 'Chờ thu',
              value: summaryQuery.data?.totalPendingAmount ?? 0,
              icon: Banknote,
              tone: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: 'Đã thu trong kỳ',
              value: summaryQuery.data?.totalCollectedAmount ?? 0,
              icon: ArrowDownToLine,
              tone: 'text-sky-600 dark:text-sky-400',
            },
            {
              label: 'Thiếu mức để lại',
              value: summaryQuery.data?.totalReserveShortageAmount ?? 0,
              icon: AlertTriangle,
              tone: 'text-amber-600 dark:text-amber-400',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="border-border bg-background-secondary min-w-0 rounded-xl border p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
                    {card.label}
                  </p>
                  <Icon size={16} className={`shrink-0 ${card.tone}`} />
                </div>
                <p
                  className={`mt-1.5 truncate text-lg font-bold tabular-nums sm:text-xl ${card.tone}`}
                >
                  {formatCurrency(card.value)}
                </p>
              </div>
            );
          })}
        </div>

        <div className="border-border bg-background-secondary shrink-0 rounded-xl border p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h3 className="text-foreground-base text-[13.5px] font-semibold">
                Chọn nhanh chi nhánh
              </h3>
              <p className="text-foreground-muted text-[12px]">
                Theo dõi riêng từng két và thu tiền khi cần.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className={cn(uiInputClass, 'h-8 w-[136px] text-[12.5px]')}
              />
              <input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className={cn(uiInputClass, 'h-8 w-[136px] text-[12.5px]')}
              />
              <button
                type="button"
                onClick={() => {
                  summaryQuery.refetch();
                  ledgerQuery.refetch();
                }}
                className={cn(uiButtonSecondaryClass, 'h-8 px-3 text-[12.5px]')}
              >
                <RefreshCw
                  size={14}
                  className={
                    summaryQuery.isFetching || ledgerQuery.isFetching ? 'animate-spin' : ''
                  }
                />
                Tải lại
              </button>
              {canCollect ? (
                <button
                  type="button"
                  disabled={!selectedBranch}
                  onClick={() => setIsCollectModalOpen(true)}
                  className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-[12.5px]')}
                >
                  <ArrowDownToLine size={14} />
                  Thu tiền két
                </button>
              ) : null}
            </div>
          </div>

          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {branchSummaries.map((branch) => {
              const isActive = branch.branchId === selectedBranchId;
              return (
                <button
                  key={branch.branchId}
                  type="button"
                  onClick={() => setSelectedBranchId(branch.branchId)}
                  className={cn(
                    'min-w-[180px] shrink-0 rounded-lg border px-3 py-2 text-left transition-colors',
                    isActive
                      ? 'border-primary-500/50 bg-primary-500/12 text-primary-700 dark:text-primary-400'
                      : 'border-border bg-background-base text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base',
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="bg-primary-500/12 text-primary-700 dark:text-primary-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
                      {getBranchInitials(branch.branchName)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold">{branch.branchName}</p>
                      <p className="text-[11.5px] tabular-nums opacity-80">
                        Chờ thu {formatCurrency(branch.pendingAmount)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {selectedBranch ? (
          <div className="grid shrink-0 grid-cols-2 gap-2.5 md:grid-cols-4">
            {[
              {
                label: 'Két hiện tại',
                value: selectedBranch.currentCashAmount,
                tone: 'text-foreground-base',
              },
              {
                label: 'Mức để lại',
                value: selectedBranch.targetReserveAmount,
                tone: 'text-primary-600 dark:text-primary-400',
              },
              {
                label: 'Chờ thu',
                value: selectedBranch.pendingAmount,
                tone: 'text-emerald-600 dark:text-emerald-400',
              },
              {
                label: 'Thiếu để lại',
                value: selectedBranch.reserveShortageAmount,
                tone:
                  selectedBranch.reserveShortageAmount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-foreground-base',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="border-border bg-background-secondary min-w-0 rounded-xl border px-3.5 py-2.5"
              >
                <p className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
                  {item.label}
                </p>
                <p className={`mt-1 truncate text-base font-bold tabular-nums ${item.tone}`}>
                  {formatCurrency(item.value)}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        <DataListShell className="min-h-0 flex-1">
          <DataListTable
            columns={VAULT_COLUMNS}
            isLoading={ledgerQuery.isLoading}
            isEmpty={!ledgerQuery.isLoading && entries.length === 0}
            loadingText="Đang tải timeline thu két..."
            emptyText="Chưa có dòng tiền két trong khoảng thời gian này."
          >
            {entries.map((entry: CashVaultEntry, index) => (
              <tr key={entry.id} className="hover:bg-background-tertiary/50 transition-colors">
                <td className="text-foreground-muted px-4 py-2 text-xs tabular-nums">
                  {index + 1}
                </td>
                <td className="px-3 py-2">
                  <div className="text-foreground-base text-[13px] font-semibold tabular-nums">
                    {formatDateTime(entry.occurredAt)}
                  </div>
                  {entry.shiftStaffName ? (
                    <div className="text-foreground-muted text-[11.5px]">
                      Ca: {entry.shiftStaffName}
                    </div>
                  ) : null}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${entryTypeClass(entry.entryType)}`}
                  >
                    {entryTypeLabel(entry.entryType)}
                  </span>
                </td>
                <td className="text-foreground-secondary px-3 py-2 text-[13px]">
                  {entry.performedByName ?? entry.shiftStaffName ?? '-'}
                </td>
                <td className="px-3 py-2 text-right text-[13px] tabular-nums">
                  {entry.cashBeforeAmount === null || entry.cashBeforeAmount === undefined
                    ? '-'
                    : formatCurrency(entry.cashBeforeAmount)}
                </td>
                <td
                  className={`px-3 py-2 text-right text-[13px] font-semibold tabular-nums ${
                    entry.deltaAmount >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {entry.deltaAmount >= 0 ? '+' : ''}
                  {formatCurrency(entry.deltaAmount)}
                </td>
                <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                  {entry.entryType === 'SHIFT_CLOSE' ? formatCurrency(entry.netCashAmount) : '-'}
                </td>
                <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                  {entry.entryType === 'SHIFT_CLOSE'
                    ? formatCurrency(entry.reserveTopUpAmount)
                    : '-'}
                </td>
                <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {entry.entryType === 'SHIFT_CLOSE'
                    ? formatCurrency(entry.withdrawableAmount)
                    : '-'}
                </td>
                <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                  {entry.collectedAmount > 0 ? formatCurrency(entry.collectedAmount) : '-'}
                </td>
                <td className="text-foreground-base px-3 py-2 text-right text-[13px] font-semibold tabular-nums">
                  {formatCurrency(entry.cashAfterAmount)}
                </td>
                <td className="px-3 py-2 text-right text-[13px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(entry.pendingAmount)}
                </td>
                <td
                  className={`px-3 py-2 text-right text-[13px] font-bold tabular-nums ${
                    entry.reserveShortageAmount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-foreground-muted'
                  }`}
                >
                  {formatCurrency(entry.reserveShortageAmount)}
                </td>
                <td className="text-foreground-muted max-w-[240px] px-3 py-2 text-[12.5px]">
                  <div className="line-clamp-2">
                    {entry.note ??
                      (entry.entryType === 'SHIFT_CLOSE' ? 'Tự động ghi nhận khi chốt ca' : '-')}
                  </div>
                </td>
              </tr>
            ))}
          </DataListTable>
        </DataListShell>
      </div>

      <VaultCollectionModal
        branch={selectedBranch}
        isOpen={isCollectModalOpen}
        onClose={() => setIsCollectModalOpen(false)}
      />
    </>
  );
}
