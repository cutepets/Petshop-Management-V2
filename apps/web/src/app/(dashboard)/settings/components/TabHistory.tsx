'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { History, Search, User, Activity, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { format, startOfWeek, startOfMonth, subDays } from 'date-fns';
import { api } from '@/lib/api';
import { FormGrid, FormSection, uiInputClass, uiSelectClass } from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

export function TabHistory() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [timeRange, setTimeRange] = useState('this_week');

  const defaultDates = useMemo(() => {
    const today = new Date();
    return {
      today: { from: format(today, 'yyyy-MM-dd'), to: format(today, 'yyyy-MM-dd') },
      yesterday: {
        from: format(subDays(today, 1), 'yyyy-MM-dd'),
        to: format(subDays(today, 1), 'yyyy-MM-dd'),
      },
      this_week: {
        from: format(startOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
        to: format(today, 'yyyy-MM-dd'),
      },
      this_month: {
        from: format(startOfMonth(today), 'yyyy-MM-dd'),
        to: format(today, 'yyyy-MM-dd'),
      },
    };
  }, []);

  const [dateFrom, setDateFrom] = useState(defaultDates.this_week.from);
  const [dateTo, setDateTo] = useState(defaultDates.this_week.to);
  const [action, setAction] = useState('all');
  const [target, setTarget] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (timeRange !== 'custom') {
      const range = defaultDates[timeRange as keyof typeof defaultDates];
      if (range) {
        setDateFrom(range.from);
        setDateTo(range.to);
      }
    }
  }, [timeRange, defaultDates]);

  const handleCustomDateChange = (type: 'from' | 'to', value: string) => {
    if (type === 'from') setDateFrom(value);
    if (type === 'to') setDateTo(value);
    setTimeRange('custom');
  };

  const { data: logRes, isLoading } = useQuery({
    queryKey: ['activity-logs', page, limit, dateFrom, dateTo, action, target, search],
    queryFn: async () => {
      const res = await api.get('/activity-logs', {
        params: {
          page,
          limit,
          from: dateFrom,
          to: dateTo,
          action: action !== 'all' ? action : undefined,
          target: target !== 'all' ? target : undefined,
          search: search || undefined,
        },
      });
      return res.data;
    },
  });

  const logs = logRes?.data || [];
  const total = logRes?.total || 0;
  const totalPages = Math.ceil(total / limit);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Compact Stats Row */}
      <FormGrid cols={3}>
        <div className="border-border bg-background-secondary flex items-center gap-3 rounded-xl border px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <Activity size={17} />
          </div>
          <div>
            <p className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wide">
              Hôm nay
            </p>
            <p className="text-foreground-base text-lg font-bold tabular-nums">142</p>
          </div>
        </div>

        <div className="border-border bg-background-secondary flex items-center gap-3 rounded-xl border px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <History size={17} />
          </div>
          <div>
            <p className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wide">
              Tổng thao tác
            </p>
            <p className="text-foreground-base text-lg font-bold tabular-nums">{total || '--'}</p>
          </div>
        </div>

        <div className="border-border bg-background-secondary flex items-center gap-3 rounded-xl border px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <User size={17} />
          </div>
          <div>
            <p className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wide">
              Người dùng
            </p>
            <p className="text-foreground-base text-lg font-bold tabular-nums">4</p>
          </div>
        </div>
      </FormGrid>

      <FormSection
        title="Nhật ký hoạt động hệ thống"
        description="Theo dõi các thay đổi dữ liệu sản phẩm, đơn hàng và khách hàng theo nhân sự."
        icon={<History size={15} />}
        noPadding
      >
        {/* Filter Toolbar */}
        <div className="border-border bg-background-base/60 flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              size={14}
            />
            <input
              placeholder="Tìm tên nhân viên, chi tiết..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={cn(uiInputClass, 'h-8 pl-8 text-xs')}
            />
          </div>

          <select
            aria-label="Lọc hành động"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className={cn(uiSelectClass, 'h-8 w-auto min-w-[130px] text-xs')}
          >
            <option value="all">Tất cả action</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>

          <select
            aria-label="Lọc đối tượng"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className={cn(uiSelectClass, 'h-8 w-auto min-w-[120px] text-xs')}
          >
            <option value="all">Tất cả mục</option>
            <option value="Product">Product</option>
            <option value="Order">Order</option>
            <option value="Customer">Customer</option>
          </select>

          <select
            aria-label="Khoảng thời gian"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className={cn(uiSelectClass, 'h-8 w-auto min-w-[120px] text-xs font-medium')}
          >
            <option value="today">Hôm nay</option>
            <option value="yesterday">Hôm qua</option>
            <option value="this_week">Tuần này</option>
            <option value="this_month">Tháng này</option>
            <option value="custom">Tùy chỉnh</option>
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Từ ngày"
              className={cn(uiInputClass, 'h-8 w-auto px-2.5 text-xs')}
              value={dateFrom}
              onChange={(e) => handleCustomDateChange('from', e.target.value)}
            />
            <span className="text-foreground-muted text-xs">→</span>
            <input
              type="date"
              aria-label="Đến ngày"
              className={cn(uiInputClass, 'h-8 w-auto px-2.5 text-xs')}
              value={dateTo}
              onChange={(e) => handleCustomDateChange('to', e.target.value)}
            />
          </div>
        </div>

        {/* Log List */}
        <div>
          {isLoading ? (
            <div className="text-foreground-muted py-16 text-center text-sm">
              Đang tải lịch sử...
            </div>
          ) : logs.length === 0 ? (
            <div className="text-foreground-muted flex flex-col items-center justify-center gap-2 py-16 text-sm">
              <History size={32} className="opacity-30" />
              <p>Chưa có lịch sử thao tác nào.</p>
            </div>
          ) : (
            <div className="divide-border divide-y">
              {logs.map((log: any) => (
                <div
                  key={log.id}
                  className="hover:bg-background-base/70 flex items-start gap-3 px-4 py-3 transition-colors"
                >
                  <div className="border-primary-500/20 bg-primary-500/10 text-primary-700 dark:text-primary-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold">
                    {log.user?.fullName?.[0] || 'U'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-foreground-base text-[13px]">
                        <span className="font-semibold">{log.user?.fullName}</span> đã thực hiện{' '}
                        <span className="bg-primary-500/12 text-primary-700 dark:text-primary-400 rounded px-1.5 py-0.5 text-xs font-semibold">
                          {log.action}
                        </span>
                      </p>
                      <div className="text-foreground-muted flex items-center gap-1 text-xs tabular-nums">
                        <Clock size={12} />
                        {format(new Date(log.createdAt), 'dd/MM/yyyy HH:mm')}
                      </div>
                    </div>
                    <p className="text-foreground-secondary mt-0.5 text-xs">{log.description}</p>
                    <span className="bg-background-tertiary text-foreground-muted mt-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                      {log.target}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pagination Footer */}
        {logs.length > 0 ? (
          <div className="border-border bg-background-base/60 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-foreground-muted">Hiển thị:</span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className={cn(uiSelectClass, 'h-7 w-auto px-2 text-xs')}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-foreground-muted tabular-nums">
                Trang {page} / {Math.max(1, totalPages)} (Tổng: {total})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  aria-label="Trang trước"
                  className="border-border bg-background-secondary text-foreground-base hover:bg-background-tertiary inline-flex h-7 w-7 items-center justify-center rounded-md border disabled:opacity-45"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || totalPages === 0}
                  aria-label="Trang sau"
                  className="border-border bg-background-secondary text-foreground-base hover:bg-background-tertiary inline-flex h-7 w-7 items-center justify-center rounded-md border disabled:opacity-45"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </FormSection>
    </div>
  );
}
