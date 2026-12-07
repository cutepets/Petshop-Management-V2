'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Edit3, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { DataListShell, DataListTable } from '@petshop/ui/data-list';
import { shiftApi, type CashShift, type ShiftReviewStatus } from '@/lib/api/shift.api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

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

function isSameLocalDate(value?: string | null) {
  if (!value) return false;
  const date = new Date(value);
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function diffTone(value?: number | null) {
  const amount = Number(value) || 0;
  if (amount === 0) return 'text-emerald-600 dark:text-emerald-400';
  return amount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';
}

type ReviewStatusOption = {
  value: ShiftReviewStatus;
  label: string;
  activeClass: string;
  inactiveClass: string;
};

const REVIEW_STATUS_OPTIONS: ReviewStatusOption[] = [
  {
    value: 'PENDING',
    label: 'Chờ duyệt',
    activeClass: 'border-slate-400/50 bg-slate-500/12 text-slate-700 dark:text-slate-300',
    inactiveClass:
      'border-border bg-background-base text-foreground-muted hover:border-slate-400 hover:text-foreground-base',
  },
  {
    value: 'APPROVED',
    label: 'Duyệt',
    activeClass: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
    inactiveClass:
      'border-border bg-background-base text-foreground-muted hover:border-emerald-500/50 hover:text-emerald-700',
  },
  {
    value: 'CHECKED',
    label: 'Sai tiền',
    activeClass: 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-400',
    inactiveClass:
      'border-border bg-background-base text-foreground-muted hover:border-rose-500/50 hover:text-rose-700',
  },
  {
    value: 'REJECTED',
    label: 'Cần xử lý',
    activeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-400',
    inactiveClass:
      'border-border bg-background-base text-foreground-muted hover:border-amber-500/50 hover:text-amber-700',
  },
];

function getStatusBadge(status: ShiftReviewStatus) {
  return REVIEW_STATUS_OPTIONS.find((o) => o.value === status) ?? REVIEW_STATUS_OPTIONS[0];
}

type ReviewForm = {
  openAmount: string;
  closeAmount: string;
  employeeNote: string;
  managerConclusion: string;
  reviewStatus: ShiftReviewStatus;
};

function buildReviewForm(shift: CashShift): ReviewForm {
  return {
    openAmount: String(Math.round(shift.openAmount || 0)),
    closeAmount:
      shift.closeAmount === null || shift.closeAmount === undefined
        ? ''
        : String(Math.round(shift.closeAmount)),
    employeeNote: shift.employeeNote ?? '',
    managerConclusion: shift.managerConclusion ?? '',
    reviewStatus: shift.reviewStatus,
  };
}

function parseAmount(value: string) {
  const parsed = Number(value.replace(/\D/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

type ShiftReviewModalProps = {
  shift: CashShift | null;
  canManage: boolean;
  canEditBook: boolean;
  canDelete: boolean;
  isDeletePending: boolean;
  onClose: () => void;
  onDelete: (shift: CashShift) => void;
};

function ShiftReviewModal({
  shift,
  canManage,
  canEditBook,
  canDelete,
  isDeletePending,
  onClose,
  onDelete,
}: ShiftReviewModalProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ReviewForm | null>(shift ? buildReviewForm(shift) : null);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    setForm(shift ? buildReviewForm(shift) : null);
    setIsEditing(false);
  }, [shift]);

  const updateShift = useMutation({
    mutationFn: () => {
      if (!shift || !form) throw new Error('Missing shift');
      const canReview = canManage && shift.reviewStatus !== 'APPROVED';
      const payload: Parameters<typeof shiftApi.update>[1] = {};

      if (canEditBook && isEditing) {
        payload.openAmount = parseAmount(form.openAmount);
        payload.closeAmount = form.closeAmount.trim() ? parseAmount(form.closeAmount) : null;
        payload.employeeNote = form.employeeNote;
      }
      if (canReview) {
        payload.managerConclusion = form.managerConclusion;
        payload.reviewStatus = form.reviewStatus;
      }

      return shiftApi.update(shift.id, payload);
    },
    onSuccess: () => {
      toast.success('Đã cập nhật ca tiền mặt');
      queryClient.invalidateQueries({ queryKey: ['finance', 'cash-shifts'] });
      queryClient.invalidateQueries({ queryKey: ['cash-shifts'] });
      setIsEditing(false);
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể cập nhật ca tiền mặt');
    },
  });

  const summary = shift?.summarySnapshot ?? shift?.summary;
  const statusBadge = form ? getStatusBadge(form.reviewStatus) : REVIEW_STATUS_OPTIONS[0];
  const canReview = Boolean(shift && canManage && shift.reviewStatus !== 'APPROVED');
  const canEditAmounts = canEditBook && isEditing;
  const canSave = canReview || canEditAmounts;

  return (
    <AppDialog
      open={Boolean(shift && form)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidth="3xl"
      title={
        <div className="flex flex-wrap items-center gap-2">
          <span>Kiểm tra ca tiền mặt</span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${statusBadge.activeClass}`}
          >
            {statusBadge.label}
          </span>
        </div>
      }
      description={
        shift
          ? `${shift.branchName ?? 'Chi nhánh'} · ${shift.staffName ?? '-'} · Chốt ${formatDateTime(shift.closedAt)}`
          : undefined
      }
      footer={
        shift ? (
          <>
            {canDelete ? (
              <button
                type="button"
                disabled={isDeletePending || shift.status !== 'CLOSED'}
                onClick={() => onDelete(shift)}
                className={cn(uiButtonDangerClass, 'mr-auto')}
              >
                <Trash2 size={14} />
                Xoá
              </button>
            ) : null}
            <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
              Đóng
            </button>
            {canEditBook && !isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className={uiButtonSecondaryClass}
              >
                <Edit3 size={14} />
                Sửa sổ
              </button>
            ) : null}
            {canSave ? (
              <button
                type="button"
                disabled={updateShift.isPending}
                onClick={() => updateShift.mutate()}
                className={uiButtonPrimaryClass}
              >
                <CheckCircle2 size={14} />
                {updateShift.isPending ? 'Đang lưu...' : 'Lưu duyệt'}
              </button>
            ) : null}
          </>
        ) : undefined
      }
    >
      {shift && form ? (
        <div className="space-y-4">
          <FormGrid cols={2} className="gap-3">
            <div className="space-y-1.5">
              {(
                [
                  ['Nhân viên mở ca', shift.staffName ?? '-'],
                  ['Chi nhánh', shift.branchName ?? '-'],
                  ['Trạng thái ca', shift.status === 'CLOSED' ? 'Đã đóng' : 'Đang mở'],
                  ['Đã chốt lại', `${shift.closeCount ?? 0} lần`],
                  ['Mở ca', formatDateTime(shift.openedAt)],
                  ['Chốt ca', formatDateTime(shift.closedAt)],
                ] as [string, string][]
              ).map(([label, value]) => (
                <div
                  key={label}
                  className="border-border bg-background-base flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[13px]"
                >
                  <span className="text-foreground-muted">{label}</span>
                  <strong className="text-foreground-base text-right">{value}</strong>
                </div>
              ))}

              {shift.employeeNote ? (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[13px]">
                  <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                    Ghi chú nhân viên
                  </p>
                  <p className="text-foreground-base">{shift.employeeNote}</p>
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              {[
                { label: 'Tiền đầu ca', value: shift.openAmount },
                { label: 'Thu tiền mặt', value: summary?.cashIncome ?? shift.cashIncomeAmount },
                {
                  label: 'Chi/hoàn tiền mặt',
                  value: summary?.cashExpense ?? shift.cashExpenseAmount,
                },
                { label: 'Bán được', value: shift.netCashAmount ?? summary?.netCashAmount ?? 0 },
                {
                  label: 'Bù két',
                  value: shift.reserveTopUpAmount ?? summary?.reserveTopUpAmount ?? 0,
                },
                {
                  label: 'Thực rút',
                  value: shift.withdrawableAmount ?? summary?.withdrawableAmount ?? 0,
                },
                { label: 'Đã thu', value: shift.collectedAmount ?? 0 },
                {
                  label: 'Còn chờ thu',
                  value: shift.pendingCollectionAmount ?? summary?.pendingCollectionAmount ?? 0,
                },
                {
                  label: 'Cần thu được',
                  value: shift.expectedCloseAmount ?? summary?.expectedCloseAmount ?? 0,
                },
                { label: 'Chốt cuối ca', value: shift.closeAmount ?? 0 },
              ].map(({ label, value }) => (
                <div
                  key={label}
                  className="border-border bg-background-base flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[13px]"
                >
                  <span className="text-foreground-muted">{label}</span>
                  <strong className="text-foreground-base tabular-nums">
                    {formatCurrency(Number(value) || 0)}
                  </strong>
                </div>
              ))}
              <div className="border-border bg-background-base flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[13px]">
                <span className="text-foreground-muted">Chênh lệch</span>
                <strong
                  className={`text-[15px] font-bold tabular-nums ${diffTone(shift.differenceAmount)}`}
                >
                  {formatCurrency(shift.differenceAmount)}
                </strong>
              </div>
            </div>
          </FormGrid>

          <div className="border-border space-y-3 border-t pt-3.5">
            {canEditBook && isEditing ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-700 dark:text-amber-300">
                <span>
                  Đang ở chế độ sửa sổ — nhập lại tiền đầu ca / cuối ca nếu nhân viên chốt nhầm.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setForm(buildReviewForm(shift));
                  }}
                  className="rounded-md border border-amber-500/40 px-2.5 py-1 text-xs font-semibold hover:bg-amber-500/15"
                >
                  Huỷ sửa
                </button>
              </div>
            ) : null}

            <FormGrid cols={2}>
              <FormField label="Tiền đầu ca">
                <input
                  value={formatCurrency(parseAmount(form.openAmount))}
                  disabled={!canEditAmounts}
                  onChange={(e) =>
                    setForm((cur) => (cur ? { ...cur, openAmount: e.target.value } : cur))
                  }
                  className={cn(uiInputClass, 'text-right tabular-nums')}
                />
              </FormField>
              <FormField label="Tiền thực tế cuối ca">
                <input
                  value={form.closeAmount ? formatCurrency(parseAmount(form.closeAmount)) : ''}
                  disabled={!canEditAmounts}
                  onChange={(e) =>
                    setForm((cur) => (cur ? { ...cur, closeAmount: e.target.value } : cur))
                  }
                  className={cn(uiInputClass, 'text-right tabular-nums')}
                />
              </FormField>
            </FormGrid>

            <FormGrid cols={2}>
              <FormField label="Ghi chú nhân viên">
                <textarea
                  value={form.employeeNote}
                  disabled={!canEditAmounts}
                  onChange={(e) =>
                    setForm((cur) => (cur ? { ...cur, employeeNote: e.target.value } : cur))
                  }
                  rows={2}
                  className={cn(uiTextareaClass, 'resize-none')}
                  placeholder="Ghi chú khi đếm lại tiền..."
                />
              </FormField>
              <FormField label="Kết luận quản lý">
                <textarea
                  value={form.managerConclusion}
                  disabled={!canReview}
                  onChange={(e) =>
                    setForm((cur) => (cur ? { ...cur, managerConclusion: e.target.value } : cur))
                  }
                  rows={2}
                  className={cn(uiTextareaClass, 'resize-none')}
                  placeholder="Ví dụ: đủ tiền, thiếu tiền cần nhân viên giải trình..."
                />
              </FormField>
            </FormGrid>

            <FormField label="Trạng thái duyệt">
              <div className="flex flex-wrap gap-2">
                {REVIEW_STATUS_OPTIONS.filter((opt) => opt.value !== 'PENDING').map((opt) => {
                  const isActive = form.reviewStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!canReview}
                      onClick={() => {
                        if (!canReview) return;
                        setForm((cur) => (cur ? { ...cur, reviewStatus: opt.value } : cur));
                      }}
                      className={`rounded-lg border px-3.5 py-1.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                        isActive ? opt.activeClass : opt.inactiveClass
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {form.reviewStatus === 'PENDING' ? (
                  <span
                    className={`rounded-lg border px-3.5 py-1.5 text-[13px] font-semibold ${REVIEW_STATUS_OPTIONS[0].activeClass}`}
                  >
                    Chờ duyệt
                  </span>
                ) : null}
              </div>
            </FormField>
          </div>
        </div>
      ) : null}
    </AppDialog>
  );
}

const SHIFT_COLUMNS = [
  { id: 'date', label: 'Ngày ca', minWidth: 'min-w-[160px]' },
  { id: 'branch', label: 'Chi nhánh', minWidth: 'min-w-[120px]' },
  { id: 'staff', label: 'Nhân viên mở', minWidth: 'min-w-[130px]' },
  { id: 'openAmount', label: 'Đầu ca', align: 'right' as const },
  { id: 'expected', label: 'Theo app', align: 'right' as const },
  { id: 'actual', label: 'Thực tế', align: 'right' as const },
  { id: 'netCash', label: 'Bán được', align: 'right' as const },
  { id: 'reserveTopUp', label: 'Bù két', align: 'right' as const },
  { id: 'withdrawable', label: 'Thực rút', align: 'right' as const },
  { id: 'pending', label: 'Chờ thu', align: 'right' as const },
  { id: 'collected', label: 'Đã thu', align: 'right' as const },
  { id: 'diff', label: 'Thừa/thiếu', align: 'right' as const },
  { id: 'status', label: 'Trạng thái', minWidth: 'min-w-[115px]' },
];

export function CashShiftsTab() {
  const queryClient = useQueryClient();
  const { user, hasRole, isAdminOrManager, allowedBranches } = useAuthorization();
  const canManage = isAdminOrManager();
  const canDelete = hasRole(['SUPER_ADMIN', 'ADMIN']);
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth());
  const [dateTo, setDateTo] = useState(todayString());
  const [reviewStatus, setReviewStatus] = useState<ShiftReviewStatus | 'ALL'>('ALL');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');
  const [selectedShift, setSelectedShift] = useState<CashShift | null>(null);

  const query = useQuery({
    queryKey: ['finance', 'cash-shifts', dateFrom, dateTo, reviewStatus, selectedBranchId],
    queryFn: () =>
      shiftApi.list(
        {
          dateFrom,
          dateTo,
          reviewStatus,
          branchId: selectedBranchId === 'ALL' ? undefined : selectedBranchId,
          limit: 100,
        },
        { omitBranchScope: selectedBranchId === 'ALL' },
      ),
  });

  const shifts = useMemo(() => query.data?.shifts ?? [], [query.data?.shifts]);
  const selectedShiftCanEditBook = selectedShift
    ? selectedShift.reviewStatus !== 'APPROVED' &&
      (canManage ||
        (selectedShift.staffId === user?.id &&
          isSameLocalDate(selectedShift.closedAt ?? selectedShift.openedAt)))
    : false;

  const deleteShift = useMutation({
    mutationFn: (id: string) => shiftApi.remove(id),
    onSuccess: () => {
      toast.success('Đã xoá ca tiền mặt');
      queryClient.invalidateQueries({ queryKey: ['finance', 'cash-shifts'] });
      queryClient.invalidateQueries({ queryKey: ['cash-shifts'] });
      setSelectedShift(null);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể xoá ca tiền mặt');
    },
  });

  const handleDeleteShift = async (shift: CashShift) => {
    if (shift.status !== 'CLOSED') {
      toast.error('Chỉ được xoá ca đã chốt');
      return;
    }
    if (!(await confirmDialog('Xoá ca chốt này? Hành động này không thể hoàn tác.'))) return;
    deleteShift.mutate(shift.id);
  };

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="border-border bg-background-secondary flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {allowedBranches && allowedBranches.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedBranchId('ALL')}
                className={cn(
                  'h-8 rounded-lg border px-3 text-[12.5px] font-semibold transition-colors',
                  selectedBranchId === 'ALL'
                    ? 'border-primary-500/40 bg-primary-500/12 text-primary-700 dark:text-primary-400'
                    : 'border-border bg-background-base text-foreground-muted hover:text-foreground-base',
                )}
              >
                Tất cả chi nhánh
              </button>
              {allowedBranches.map((branch) => (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => setSelectedBranchId(branch.id)}
                  className={cn(
                    'h-8 rounded-lg border px-3 text-[12.5px] font-semibold transition-colors',
                    selectedBranchId === branch.id
                      ? 'border-primary-500/40 bg-primary-500/12 text-primary-700 dark:text-primary-400'
                      : 'border-border bg-background-base text-foreground-muted hover:text-foreground-base',
                  )}
                >
                  {branch.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={cn(uiInputClass, 'h-8 w-[136px] text-[12.5px]')}
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={cn(uiInputClass, 'h-8 w-[136px] text-[12.5px]')}
            />
            <select
              value={reviewStatus}
              onChange={(e) => setReviewStatus(e.target.value as ShiftReviewStatus | 'ALL')}
              className={cn(uiSelectClass, 'h-8 w-auto min-w-[140px] text-[12.5px]')}
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="PENDING">Chờ duyệt</option>
              <option value="APPROVED">Duyệt</option>
              <option value="CHECKED">Sai tiền</option>
              <option value="REJECTED">Cần xử lý</option>
            </select>
            <button
              type="button"
              onClick={() => query.refetch()}
              className={cn(uiButtonSecondaryClass, 'h-8 px-3 text-[12.5px]')}
            >
              <RefreshCw size={14} className={query.isFetching ? 'animate-spin' : ''} />
              Tải lại
            </button>
          </div>
        </div>

        <DataListShell className="min-h-0 flex-1">
          <DataListTable
            columns={SHIFT_COLUMNS}
            isLoading={query.isLoading}
            isEmpty={!query.isLoading && shifts.length === 0}
            loadingText="Đang tải sổ tiền mặt..."
            emptyText="Chưa có ca tiền mặt trong khoảng thời gian này."
          >
            {shifts.map((shift, index) => {
              const badge = getStatusBadge(shift.reviewStatus);
              return (
                <tr
                  key={shift.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedShift(shift)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedShift(shift);
                    }
                  }}
                  className="hover:bg-background-tertiary/50 focus-visible:ring-primary-500 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2"
                >
                  <td className="text-foreground-muted px-4 py-2 text-xs tabular-nums">
                    {index + 1}
                  </td>
                  <td className="px-3 py-2">
                    <div className="text-foreground-base text-[13px] font-semibold tabular-nums">
                      {formatDateTime(shift.openedAt)}
                    </div>
                    <div className="text-foreground-muted text-[11.5px] tabular-nums">
                      Đóng: {formatDateTime(shift.closedAt)}
                    </div>
                  </td>
                  <td className="text-foreground-secondary px-3 py-2 text-[13px]">
                    {shift.branchName ?? '-'}
                  </td>
                  <td className="text-foreground-secondary px-3 py-2 text-[13px]">
                    {shift.staffName ?? '-'}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums">
                    {formatCurrency(shift.openAmount)}
                  </td>
                  <td className="text-primary-600 dark:text-primary-400 px-3 py-2 text-right text-[13px] font-semibold tabular-nums">
                    {formatCurrency(shift.expectedCloseAmount)}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums">
                    {formatCurrency(shift.closeAmount)}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                    {formatCurrency(shift.netCashAmount)}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {formatCurrency(shift.reserveTopUpAmount)}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(shift.withdrawableAmount)}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(shift.pendingCollectionAmount)}
                  </td>
                  <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                    {formatCurrency(shift.collectedAmount)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right text-[13px] font-bold tabular-nums ${diffTone(shift.differenceAmount)}`}
                  >
                    {formatCurrency(shift.differenceAmount)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="text-foreground-secondary text-[11px] font-bold uppercase">
                      {shift.status === 'CLOSED' ? 'Đã đóng' : 'Đang mở'}
                    </div>
                    <span
                      className={`mt-0.5 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.activeClass}`}
                    >
                      {badge.label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </DataListTable>
        </DataListShell>
      </div>

      <ShiftReviewModal
        shift={selectedShift}
        canManage={canManage}
        canEditBook={selectedShiftCanEditBook}
        canDelete={canDelete}
        isDeletePending={deleteShift.isPending}
        onClose={() => setSelectedShift(null)}
        onDelete={handleDeleteShift}
      />
    </>
  );
}
