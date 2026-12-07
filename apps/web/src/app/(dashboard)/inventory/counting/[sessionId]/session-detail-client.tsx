'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, Clock, Package, PlayCircle, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { stockCountApi } from '@/lib/api/stock-count.api';
import { useAuthStore } from '@/stores/auth.store';
import { confirmDialog, promptDialog } from '@/components/ui/confirmation-provider';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import {
  FormSection,
  FormWorkspace,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';

const DAY_ORDER = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DAY_LABELS: Record<string, string> = {
  MON: 'Thứ 2',
  TUE: 'Thứ 3',
  WED: 'Thứ 4',
  THU: 'Thứ 5',
  FRI: 'Thứ 6',
  SAT: 'Thứ 7',
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Đang kiểm',
  SUBMITTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};

function formatDate(value: string | Date) {
  const date = new Date(value);
  return `${date.getDate().toString().padStart(2, '0')}/${(date.getMonth() + 1)
    .toString()
    .padStart(2, '0')}/${date.getFullYear()}`;
}

function toInputDate(value: string | Date) {
  return new Date(value).toISOString().slice(0, 10);
}

function clampSuggestedDate(startDate: string | Date, endDate: string | Date) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (today < start) return toInputDate(start);
  if (today > end) return toInputDate(end);
  return toInputDate(today);
}

function getShiftTone(shift: any) {
  if (shift.status === 'APPROVED') return 'border-emerald-500/30 bg-emerald-500/10';
  if (shift.status === 'SUBMITTED') return 'border-amber-500/30 bg-amber-500/10';
  if (shift.startedAt) return 'border-blue-500/30 bg-blue-500/10';
  return 'border-border bg-background-tertiary/50';
}

export function SessionDetailClient({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [selectedDate, setSelectedDate] = useState('');

  const {
    data: sessionResponse,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['stock-count-session', sessionId],
    queryFn: () => stockCountApi.getSession(sessionId),
  });

  const session = (sessionResponse as any)?.data ?? null;

  useEffect(() => {
    if (session?.startDate && session?.endDate) {
      setSelectedDate(
        (current) => current || clampSuggestedDate(session.startDate, session.endDate),
      );
    }
  }, [session?.startDate, session?.endDate]);

  const claimShiftMutation = useMutation({
    mutationFn: (countDate: string) =>
      stockCountApi.claimRandomShift(sessionId, {
        countDate,
      }),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ['stock-count-session', sessionId] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-progress'] });
      const shiftId = (response as any)?.data?.id;
      if (shiftId) {
        router.push(`/inventory/counting/shifts/${shiftId}`);
      }
    },
  });

  const approveMutation = useMutation({
    mutationFn: () => stockCountApi.approveSession(sessionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-count-session', sessionId] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-progress'] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-sessions'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (rejectionReason: string) =>
      stockCountApi.rejectSession(sessionId, { rejectionReason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-count-session', sessionId] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-progress'] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-sessions'] });
    },
  });

  const handleClaimShift = async () => {
    if (!selectedDate) {
      toast.error('Vui lòng chọn ngày kiểm.');
      return;
    }

    try {
      await claimShiftMutation.mutateAsync(selectedDate);
    } catch (error: any) {
      const message =
        error?.response?.data?.message ?? 'Không thể nhận ca kiểm ngẫu nhiên cho ngày đã chọn.';
      toast.error(Array.isArray(message) ? message.join('\n') : message);
    }
  };

  const handleApprove = async () => {
    if (!(await confirmDialog('Duyệt phiếu kiểm và áp chênh lệch vào tồn kho hiện tại?'))) {
      return;
    }

    try {
      await approveMutation.mutateAsync();
      toast.success('Phiếu kiểm đã được duyệt.');
    } catch (error: any) {
      const message = error?.response?.data?.message ?? 'Không thể duyệt phiếu kiểm.';
      toast.error(Array.isArray(message) ? message.join('\n') : message);
    }
  };

  const handleReject = async () => {
    const rejectionReason = await promptDialog('Nhập lý do từ chối phiếu kiểm:');
    if (!rejectionReason?.trim()) {
      return;
    }

    try {
      await rejectMutation.mutateAsync(rejectionReason.trim());
      toast.success('Phiếu kiểm đã bị từ chối.');
    } catch (error: any) {
      const message = error?.response?.data?.message ?? 'Không thể từ chối phiếu kiểm.';
      toast.error(Array.isArray(message) ? message.join('\n') : message);
    }
  };

  if (isLoading) {
    return (
      <div className="text-foreground-muted p-8 text-center text-sm">Đang tải phiếu kiểm...</div>
    );
  }

  if (error || !session) {
    return <div className="text-error p-8 text-center text-sm">Không tìm thấy phiếu kiểm kho.</div>;
  }

  const progressPercent = session.progressPercent ?? 0;
  const shiftsByDay = DAY_ORDER.map((dayKey) => ({
    dayKey,
    shifts: (session.shifts ?? []).filter((shift: any) => shift.shift?.startsWith(dayKey)),
  }));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <FormWorkspace>
        <div className="border-border bg-background-secondary shadow-xs flex flex-col gap-3 rounded-xl border px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-foreground-base text-lg font-bold tabular-nums">
              Phiếu kiểm tuần {session.weekNumber}/{session.year}
            </h2>
            <p className="text-foreground-muted mt-0.5 text-xs tabular-nums">
              Chi nhánh: {session.branch?.name ?? '—'} · {formatDate(session.startDate)} →{' '}
              {formatDate(session.endDate)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="border-border bg-background-tertiary text-foreground-base inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold">
              {STATUS_LABELS[session.status] ?? session.status}
            </span>
            {session.status === 'SUBMITTED' ? (
              <>
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={approveMutation.isPending}
                  className={uiButtonPrimaryClass}
                >
                  <CheckCircle2 size={15} /> Duyệt phiếu
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={rejectMutation.isPending}
                  className={uiButtonDangerClass}
                >
                  <XCircle size={15} /> Từ chối
                </button>
              </>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border p-3.5">
            <div className="text-foreground-muted flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
              <Package size={13} /> Dòng hàng
            </div>
            <div className="text-foreground-base mt-1.5 text-xl font-bold tabular-nums">
              {session.countedProducts}/{session.totalProducts}
            </div>
          </div>

          <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border p-3.5">
            <div className="text-foreground-muted flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
              <Clock size={13} /> Ca kiểm
            </div>
            <div className="text-foreground-base mt-1.5 text-xl font-bold tabular-nums">
              {session.shifts?.length ?? 0}
            </div>
          </div>

          <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border p-3.5">
            <div className="text-foreground-muted flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
              <CheckCircle2 size={13} /> Tiến độ
            </div>
            <div className="text-foreground-base mt-1.5 text-xl font-bold tabular-nums">
              {progressPercent}%
            </div>
          </div>

          <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border p-3.5">
            <div className="text-foreground-muted flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
              <CalendarDays size={13} /> Người tạo
            </div>
            <div className="text-foreground-base mt-1.5 truncate text-sm font-semibold">
              {session.creator?.fullName ?? '—'}
            </div>
          </div>
        </div>

        <FormSection
          title="Nhận ca kiểm ngẫu nhiên"
          description="Bạn có thể chọn ngày hiện tại, ngày trước chưa kiểm hoặc ngày sau muốn kiểm sớm. Hệ thống chỉ random ca chưa hoàn tất của đúng ngày đó, không cho chọn ca theo ý."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                min={toInputDate(session.startDate)}
                max={toInputDate(session.endDate)}
                onChange={(event) => setSelectedDate(event.target.value)}
                className={`${uiInputClass} w-auto`}
              />
              <button
                type="button"
                onClick={handleClaimShift}
                disabled={claimShiftMutation.isPending || session.status !== 'DRAFT'}
                className={uiButtonPrimaryClass}
              >
                <PlayCircle size={15} />
                {claimShiftMutation.isPending ? 'Đang nhận ca...' : 'Nhận ca ngẫu nhiên'}
              </button>
            </div>
          }
        >
          {session.rejectionReason ? (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
              Lý do từ chối trước đó: {session.rejectionReason}
            </div>
          ) : (
            <p className="text-foreground-muted text-xs">
              Nhận ca ngẫu nhiên để bắt đầu nhập số lượng kiểm kê theo từng sản phẩm.
            </p>
          )}
        </FormSection>

        <FormSection
          title="Danh sách ca trong tuần"
          description="Ca đã nhận hoặc đã nộp có thể mở lại để xem chi tiết."
        >
          <div className="space-y-4">
            {shiftsByDay.map(({ dayKey, shifts }) => (
              <div key={dayKey}>
                <div className="text-foreground-muted mb-2 text-xs font-semibold uppercase tracking-wider">
                  {DAY_LABELS[dayKey]}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                  {shifts.length === 0 ? (
                    <div className="border-border text-foreground-muted rounded-lg border border-dashed px-3.5 py-4 text-xs">
                      Chưa có sản phẩm gán cho ngày này.
                    </div>
                  ) : (
                    shifts.map((shift: any) => {
                      const isOwnedByCurrentUser = shift.counter?.id === user?.id;
                      const canOpen =
                        shift.status !== 'DRAFT' || shift.startedAt || isOwnedByCurrentUser;

                      return (
                        <button
                          key={shift.id}
                          type="button"
                          onClick={() =>
                            canOpen && router.push(`/inventory/counting/shifts/${shift.id}`)
                          }
                          disabled={!canOpen}
                          className={`rounded-xl border p-3.5 text-left transition ${getShiftTone(shift)} ${
                            canOpen
                              ? 'hover:border-primary-500/50 hover:shadow-xs'
                              : 'cursor-not-allowed opacity-70'
                          }`}
                        >
                          <div className="text-foreground-base text-sm font-semibold">
                            {shift.shiftLabel ?? shift.shift}
                          </div>
                          <div className="text-foreground-muted mt-1 text-xs tabular-nums">
                            {shift.countedItems}/{shift.totalItems} dòng hàng
                          </div>
                          <div className="text-foreground-secondary mt-1.5 text-xs">
                            {shift.counter?.fullName
                              ? `Người kiểm: ${shift.counter.fullName}`
                              : 'Chưa có người nhận ca'}
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs">
                            <span className="text-foreground-base font-semibold">
                              {STATUS_LABELS[shift.status] ?? shift.status}
                            </span>
                            {shift.completedAt ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Đã nộp ca
                              </span>
                            ) : shift.startedAt ? (
                              <span className="text-blue-600 dark:text-blue-400">Đang kiểm</span>
                            ) : (
                              <span className="text-foreground-muted">Chưa nhận</span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </FormSection>

        {session.approver?.fullName ? (
          <div className="border-border bg-background-secondary text-foreground-muted rounded-xl border px-4 py-3 text-xs">
            Quản lý duyệt:{' '}
            <span className="text-foreground-base font-semibold">{session.approver.fullName}</span>
            {session.approvedAt ? ` · ${formatDate(session.approvedAt)}` : ''}
          </div>
        ) : null}
      </FormWorkspace>
    </div>
  );
}
