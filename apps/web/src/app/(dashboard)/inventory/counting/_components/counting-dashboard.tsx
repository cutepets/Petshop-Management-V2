'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Plus,
  CheckCircle2,
  Clock,
  XCircle,
  Package,
  AlertTriangle,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { stockCountApi } from '@/lib/api/stock-count.api';
import { useAuthStore } from '@/stores/auth.store';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';
import {
  DataListShell,
  DataListToolbar,
  DataListTable,
  DataListPagination,
} from '@petshop/ui/data-list';

function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function getWeekDates(date: Date): { start: Date; end: Date } {
  const day = date.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);
  const saturday = new Date(monday);
  saturday.setDate(monday.getDate() + 5);
  saturday.setHours(0, 0, 0, 0);
  return { start: monday, end: saturday };
}

function formatDate(date: Date | string): string {
  const value = new Date(date);
  return `${value.getDate().toString().padStart(2, '0')}/${(value.getMonth() + 1)
    .toString()
    .padStart(2, '0')}/${value.getFullYear()}`;
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Đang kiểm',
  SUBMITTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'border border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  SUBMITTED: 'border border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  APPROVED: 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  REJECTED: 'border border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300',
};

export function CountingDashboard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const activeBranchId = useAuthStore((state) => state.activeBranchId);
  const allowedBranches = useAuthStore((state) => state.allowedBranches);

  const scopedBranchId = searchParams.get('branchId')?.trim() || '';
  const selectedBranchId = scopedBranchId || activeBranchId || '';

  const now = new Date();
  const currentWeek = getWeekNumber(now);
  const currentYear = now.getFullYear();
  const currentWeekRange = getWeekDates(now);

  const { data: sessionsData, isLoading } = useQuery({
    queryKey: ['stock-count-sessions', selectedBranchId, page, pageSize],
    queryFn: () =>
      stockCountApi.getSessions({
        branchId: selectedBranchId,
        page,
        limit: pageSize,
      }),
    enabled: !!selectedBranchId,
  });

  const { data: progressResponse } = useQuery({
    queryKey: ['stock-count-progress', selectedBranchId, currentWeek, currentYear],
    queryFn: async () => {
      try {
        return await stockCountApi.getWeeklyProgress(selectedBranchId, currentWeek, currentYear);
      } catch (error: any) {
        if (error?.response?.status === 404) {
          return null;
        }
        throw error;
      }
    },
    enabled: !!selectedBranchId,
    retry: false,
  });

  const createSessionMutation = useMutation({
    mutationFn: () =>
      stockCountApi.createSession({
        branchId: selectedBranchId,
        weekNumber: currentWeek,
        year: currentYear,
        startDate: toIsoDate(currentWeekRange.start),
        endDate: toIsoDate(currentWeekRange.end),
      }),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ['stock-count-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-progress'] });
      const sessionId = (response as any)?.data?.id;
      if (sessionId) {
        router.push(`/inventory/counting/${sessionId}`);
      }
    },
  });

  const sessions = (sessionsData as any)?.data?.data ?? [];
  const total = (sessionsData as any)?.data?.total ?? 0;
  const totalPages = (sessionsData as any)?.data?.totalPages ?? 1;
  const progress = (progressResponse as any)?.data ?? null;

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + sessions.length);

  const handleCreateSession = async () => {
    if (!selectedBranchId) {
      toast.error('Vui lòng chọn chi nhánh trước khi tạo phiếu kiểm tuần.');
      return;
    }

    try {
      await createSessionMutation.mutateAsync();
    } catch (error: any) {
      const message =
        error?.response?.data?.message ?? 'Không thể tạo phiếu kiểm tuần cho chi nhánh này.';
      toast.error(Array.isArray(message) ? message.join('\n') : message);
    }
  };

  return (
    <DataListShell>
      {selectedBranchId ? (
        <div className="border-border bg-background-secondary shadow-xs rounded-xl border p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="text-foreground-base flex items-center gap-2 text-sm font-semibold">
                <CalendarDays
                  size={16}
                  className="text-primary-600 dark:text-primary-400 shrink-0"
                />
                <span className="tabular-nums">
                  Tuần {currentWeek}/{currentYear} ({formatDate(currentWeekRange.start)} →{' '}
                  {formatDate(currentWeekRange.end)})
                </span>
              </div>
              <div className="text-foreground-muted mt-1 text-xs">
                Chi nhánh:{' '}
                <span className="text-foreground-base font-semibold">
                  {allowedBranches.find((branch) => branch.id === selectedBranchId)?.name ??
                    selectedBranchId}
                </span>
              </div>
            </div>

            {progress?.session ? (
              <button
                type="button"
                onClick={() => router.push(`/inventory/counting/${progress.session.id}`)}
                className={uiButtonSecondaryClass}
              >
                Mở phiếu tuần này <ArrowRight size={14} />
              </button>
            ) : (
              <div className="border-border bg-background-tertiary/50 text-foreground-muted rounded-lg border border-dashed px-3 py-2 text-xs">
                Tuần này chưa có phiếu kiểm kho.
              </div>
            )}
          </div>

          {progress?.session ? (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <div className="text-foreground-muted mb-1 flex items-center justify-between text-xs">
                    <span>Tiến độ kiểm trong tuần</span>
                    <span className="text-foreground-base font-semibold tabular-nums">
                      {progress.session.progressPercent}%
                    </span>
                  </div>
                  <div className="bg-background-tertiary h-2.5 w-full overflow-hidden rounded-full">
                    <div
                      className="bg-primary-500 h-full rounded-full transition-all"
                      style={{ width: `${progress.session.progressPercent}%` }}
                    />
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[progress.session.status]}`}
                >
                  {STATUS_LABELS[progress.session.status]}
                </span>
              </div>

              <div className="flex flex-wrap gap-4 text-xs tabular-nums">
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={12} /> {progress.summary.completedShifts} ca xong
                </span>
                <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                  <Clock size={12} /> {progress.summary.inProgressShifts} ca đang kiểm
                </span>
                <span className="text-foreground-muted flex items-center gap-1">
                  <Package size={12} /> {progress.session.countedProducts}/
                  {progress.session.totalProducts} dòng hàng
                </span>
              </div>

              {progress.session.rejectionReason ? (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  Lý do từ chối: {progress.session.rejectionReason}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangle size={16} className="mr-2 inline" />
          Chưa chọn chi nhánh. Vui lòng chọn chi nhánh ở menu bên trái để bắt đầu kiểm kho.
        </div>
      )}

      <DataListToolbar
        searchValue=""
        onSearchChange={() => {}}
        searchPlaceholder="Tìm phiếu kiểm..."
        showColumnToggle={false}
        showFilterToggle={false}
        extraActions={
          <button
            type="button"
            onClick={handleCreateSession}
            disabled={createSessionMutation.isPending || !selectedBranchId}
            className={uiButtonPrimaryClass}
          >
            <Plus size={15} />{' '}
            {createSessionMutation.isPending ? 'Đang tạo...' : 'Tạo phiếu kiểm tuần'}
          </button>
        }
      />

      <DataListTable
        columns={[
          { id: 'week', label: 'Tuần', width: 'w-32' },
          { id: 'branch', label: 'Chi nhánh', minWidth: 'min-w-[180px]' },
          { id: 'status', label: 'Trạng thái', width: 'w-32' },
          { id: 'progress', label: 'Tiến độ', width: 'w-44' },
          { id: 'dates', label: 'Thời gian', width: 'w-48' },
          { id: 'actions', label: 'Thao tác', width: 'w-28', align: 'right' },
        ]}
        isLoading={isLoading}
        isEmpty={!isLoading && sessions.length === 0}
        emptyText="Chưa có phiếu kiểm kho nào."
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
            pageSizeOptions={[10, 20, 50]}
            attachedToTable
            totalItemText={
              <span className="text-xs">
                Tổng <strong className="text-foreground-base tabular-nums">{total}</strong> phiếu
                kiểm
              </span>
            }
          />
        }
      >
        {sessions.map((session: any) => {
          const percent =
            session.totalProducts > 0
              ? Math.round((session.countedProducts / session.totalProducts) * 100)
              : 0;

          return (
            <tr
              key={session.id}
              onClick={() => router.push(`/inventory/counting/${session.id}`)}
              className="border-border/50 hover:bg-background-tertiary/60 h-9 cursor-pointer border-b text-[13px] transition-colors"
            >
              <td className="w-10 px-3 py-1.5" />
              <td className="w-32 px-3 py-1.5">
                <span className="text-primary-600 dark:text-primary-400 font-mono font-semibold tabular-nums">
                  Tuần {session.weekNumber}/{session.year}
                </span>
              </td>
              <td className="min-w-[180px] px-3 py-1.5">
                {session.branch ? (
                  <span className="bg-primary-500/10 text-primary-600 dark:text-primary-400 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                    <MapPin size={11} />
                    {session.branch.name}
                    {session.branch.code ? ` (${session.branch.code})` : ''}
                  </span>
                ) : (
                  <span className="text-foreground-muted text-xs">—</span>
                )}
              </td>
              <td className="w-32 px-3 py-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[session.status]}`}
                >
                  {session.status === 'APPROVED' && <CheckCircle2 size={11} />}
                  {session.status === 'REJECTED' && <XCircle size={11} />}
                  {session.status === 'SUBMITTED' && <Clock size={11} />}
                  {STATUS_LABELS[session.status]}
                </span>
              </td>
              <td className="w-44 px-3 py-1.5">
                <div className="flex items-center gap-2">
                  <div className="bg-background-tertiary h-2 w-20 overflow-hidden rounded-full">
                    <div
                      className="bg-primary-500 h-full rounded-full"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="text-foreground-muted text-xs tabular-nums">
                    {session.countedProducts}/{session.totalProducts}
                  </span>
                </div>
              </td>
              <td className="text-foreground-muted w-48 px-3 py-1.5 tabular-nums">
                {formatDate(session.startDate)} → {formatDate(session.endDate)}
              </td>
              <td
                className="w-28 px-3 py-1.5 text-right"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => router.push(`/inventory/counting/${session.id}`)}
                  className="border-border bg-background-secondary text-foreground-base hover:bg-background-tertiary inline-flex h-7 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors"
                >
                  Chi tiết
                </button>
              </td>
            </tr>
          );
        })}
      </DataListTable>
    </DataListShell>
  );
}
