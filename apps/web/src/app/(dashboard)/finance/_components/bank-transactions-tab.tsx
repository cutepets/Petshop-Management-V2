'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  DataListShell,
  DataListTable,
  DataListToolbar,
  toolbarSelectClass,
} from '@petshop/ui/data-list';
import { settingsApi, type BankTransactionInboxItem } from '@/lib/api/settings.api';
import { confirmDialog } from '@/components/ui/confirmation-provider';

function formatDateTime(value: string | null) {
  if (!value) return 'Chưa có';
  return new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

function formatCurrency(value: number) {
  return value.toLocaleString('vi-VN');
}

function getDirectionLabel(direction: string) {
  return direction === 'OUT' ? 'Chi' : 'Thu';
}

function getBankTransactionStatusMeta(transaction: BankTransactionInboxItem) {
  switch (transaction.status) {
    case 'APPLIED':
    case 'SUGGESTED':
    case 'IGNORED':
      return {
        label: 'Đã khớp',
        className: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
      };
    case 'REVIEW':
      return {
        label: 'Không thấy khớp',
        className: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
      };
    case 'DUPLICATE':
      return {
        label: 'Trùng webhook',
        className: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400',
      };
    case 'REJECTED':
      return {
        label: 'Lỗi xử lý',
        className: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400',
      };
    default:
      return {
        label: 'Đã nhận',
        className: 'border-border bg-background-tertiary text-foreground-secondary',
      };
  }
}

const COLUMNS = [
  { id: 'source', label: 'Nguồn', minWidth: 'min-w-[140px]' },
  { id: 'amount', label: 'Số tiền', width: 'w-36', align: 'right' as const },
  { id: 'account', label: 'Tài khoản', minWidth: 'min-w-[150px]' },
  { id: 'description', label: 'Nội dung', minWidth: 'min-w-[260px]' },
  { id: 'reconcile', label: 'Đối soát', minWidth: 'min-w-[160px]' },
  { id: 'status', label: 'Trạng thái', minWidth: 'min-w-[140px]' },
  { id: 'time', label: 'Thời gian', minWidth: 'min-w-[150px]' },
  { id: 'actions', label: '', width: 'w-14', align: 'right' as const },
];

type Props = {
  canManagePayment: boolean;
};

export function BankTransactionsTab({ canManagePayment }: Props) {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<'all' | 'real' | 'test'>('all');
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');

  const bankTransactionsQuery = useQuery({
    queryKey: ['settings', 'bank-transactions', scope, status, search],
    queryFn: () =>
      settingsApi.getBankTransactions({ scope, status, search: search.trim() || undefined }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => settingsApi.deleteBankTransaction(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'bank-transactions'] });
      toast.success('Đã xoá dữ liệu test webhook');
    },
    onError: (error: any) => {
      toast.error(
        error?.response?.data?.message ?? error?.message ?? 'Không thể xoá dữ liệu test webhook',
      );
    },
  });

  const records = useMemo(() => bankTransactionsQuery.data ?? [], [bankTransactionsQuery.data]);
  const summary = useMemo(
    () => ({
      total: records.length,
      real: records.filter((item) => !item.isTest).length,
      test: records.filter((item) => item.isTest).length,
    }),
    [records],
  );

  const handleDelete = async (transaction: BankTransactionInboxItem) => {
    if (!transaction.isTest || !canManagePayment || deleteMutation.isPending) return;
    const confirmed = await confirmDialog(`Xoá dữ liệu test ${transaction.id}?`);
    if (!confirmed) return;
    deleteMutation.mutate(transaction.id);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3">
      <div className="grid shrink-0 grid-cols-3 gap-2.5">
        {[
          { label: 'Tổng giao dịch nhận', value: summary.total, tone: 'text-foreground-base' },
          {
            label: 'Giao dịch thật',
            value: summary.real,
            tone: 'text-emerald-600 dark:text-emerald-400',
          },
          { label: 'Giao dịch test', value: summary.test, tone: 'text-sky-600 dark:text-sky-400' },
        ].map((card) => (
          <div
            key={card.label}
            className="border-border bg-background-secondary min-w-0 rounded-xl border p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <p className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
              {card.label}
            </p>
            <p className={`mt-1.5 text-lg font-bold tabular-nums sm:text-xl ${card.tone}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {bankTransactionsQuery.isError ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-700 dark:text-rose-400">
          {(bankTransactionsQuery.error as any)?.response?.data?.message ??
            (bankTransactionsQuery.error as any)?.message ??
            'Không tải được lịch sử chuyển khoản.'}
        </div>
      ) : null}

      <DataListShell className="min-h-0 flex-1">
        <DataListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm nội dung, số TK, mã đơn, intent..."
          showFilterToggle={false}
          showColumnToggle={false}
          filterSlot={
            <>
              <select
                value={scope}
                onChange={(event) => setScope(event.target.value as 'all' | 'real' | 'test')}
                className={toolbarSelectClass}
              >
                <option value="all">Tất cả nguồn</option>
                <option value="real">Thật</option>
                <option value="test">Test</option>
              </select>
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className={toolbarSelectClass}
              >
                <option value="ALL">Mọi trạng thái</option>
                <option value="RECEIVED">Đã nhận</option>
                <option value="SUGGESTED">Đã khớp</option>
                <option value="APPLIED">Đã khớp</option>
                <option value="REVIEW">Không thấy khớp</option>
                <option value="DUPLICATE">Trùng webhook</option>
                <option value="IGNORED">Đã khớp</option>
                <option value="REJECTED">Lỗi xử lý</option>
              </select>
            </>
          }
        />

        <DataListTable
          columns={COLUMNS}
          isLoading={bankTransactionsQuery.isLoading}
          isEmpty={!bankTransactionsQuery.isLoading && records.length === 0}
          loadingText="Đang tải giao dịch ngân hàng..."
          emptyText="Chưa có giao dịch nào phù hợp bộ lọc hiện tại."
        >
          {records.map((transaction, index) => {
            const statusMeta = getBankTransactionStatusMeta(transaction);
            return (
              <tr
                key={transaction.id}
                className="hover:bg-background-tertiary/50 align-top transition-colors"
              >
                <td className="text-foreground-muted px-4 py-2 text-xs tabular-nums">
                  {index + 1}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                          transaction.isTest
                            ? 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400'
                            : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {transaction.isTest ? 'TEST' : 'REAL'}
                      </span>
                      <span className="text-foreground-base font-mono text-xs">
                        {transaction.provider}
                      </span>
                    </div>
                    <div className="text-foreground-muted text-[11.5px]">
                      Nhận {transaction.sourceCount} lần
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="text-foreground-base text-[13px] font-semibold tabular-nums">
                    {formatCurrency(transaction.amount)} {transaction.currency}
                  </div>
                  <div className="text-foreground-muted text-[11.5px]">
                    {getDirectionLabel(transaction.direction)}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className="text-foreground-base font-mono text-[13px]">
                    {transaction.accountNumber}
                  </div>
                  <div className="text-foreground-muted text-[11.5px]">
                    BIN {transaction.bankBin ?? '-'}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className="text-foreground-base max-w-[340px] whitespace-normal break-words text-[13px]">
                    {transaction.description}
                  </div>
                  <div className="text-foreground-muted mt-0.5 font-mono text-[11.5px]">
                    {transaction.normalizedDescription}
                  </div>
                </td>
                <td className="px-3 py-2">
                  {transaction.matchedPaymentIntent ? (
                    <div className="space-y-0.5">
                      <div className="text-foreground-base font-mono text-[12.5px]">
                        {transaction.matchedPaymentIntent.code}
                      </div>
                      {transaction.matchedPaymentIntent.orderId ? (
                        <Link
                          href={`/orders/${transaction.matchedPaymentIntent.orderId}`}
                          className="text-primary-600 dark:text-primary-400 text-xs font-medium transition-colors hover:underline"
                        >
                          {transaction.matchedPaymentIntent.orderNumber ??
                            transaction.matchedPaymentIntent.orderId}
                        </Link>
                      ) : (
                        <div className="text-foreground-muted text-xs">
                          {transaction.matchedPaymentIntent.orderNumber ?? 'Không có đơn'}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-foreground-muted text-xs">Không thấy khớp đơn hàng</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-col items-start gap-1">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                    <span className="text-foreground-muted text-[11.5px]">
                      {transaction.note ?? transaction.classification}
                    </span>
                  </div>
                </td>
                <td className="text-foreground-muted px-3 py-2 text-[11.5px] tabular-nums">
                  <div>Txn: {formatDateTime(transaction.txnAt)}</div>
                  <div className="mt-0.5">Tạo: {formatDateTime(transaction.createdAt)}</div>
                </td>
                <td className="px-3 py-2 text-right">
                  {transaction.isTest && canManagePayment ? (
                    <button
                      type="button"
                      disabled={deleteMutation.isPending}
                      onClick={() => handleDelete(transaction)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-600 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-rose-400"
                      title="Xóa test"
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </DataListTable>
      </DataListShell>
    </div>
  );
}
