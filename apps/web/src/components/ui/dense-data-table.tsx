'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  GripVertical,
  Inbox,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { TableCheckbox } from '@petshop/ui/data-list';
import { cn } from '@/lib/utils';

// ── Responsive Priority Utilities ────────────────────────────────────────────

export type ColumnPriority = 1 | 2 | 3 | 4;

export function getPriorityCellClass(priority?: ColumnPriority): string {
  switch (priority) {
    case 2:
      return 'hidden sm:table-cell';
    case 3:
      return 'hidden lg:table-cell';
    case 4:
      return 'hidden xl:table-cell';
    default:
      return '';
  }
}

export interface DenseColumnDef<TId extends string = string> {
  id: TId;
  label: string;
  align?: 'left' | 'center' | 'right';
  width?: string;
  minWidth?: string;
  priority?: ColumnPriority;
  /** Sticky left applies to primary identifier column (positioned after checkbox if selectable) */
  sticky?: 'left' | 'right';
  headerClassName?: string;
}

// ── Outer Page Wrapper ───────────────────────────────────────────────────────

export function DataListPage({
  tabs,
  toolbar,
  bulkBar,
  children,
  className,
}: {
  tabs?: React.ReactNode;
  toolbar?: React.ReactNode;
  bulkBar?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-datalist-page
      className={cn(
        'bg-background-base flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden',
        className,
      )}
    >
      {tabs}
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-2 overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {toolbar}
        {bulkBar}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

// ── FilterBar (Compact Frameless Enterprise Toolbar) ─────────────────────────

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchClassName?: string;
  filters?: React.ReactNode;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  actions?: React.ReactNode;
  primaryAction?: React.ReactNode;
  className?: string;
}

export function FilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  searchClassName,
  filters,
  hasActiveFilters = false,
  onClearFilters,
  actions,
  primaryAction,
  className,
}: FilterBarProps) {
  return (
    <div
      className={cn(
        'flex w-full min-w-0 shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between',
        className,
      )}
    >
      {/* Left: Search + Filter Chips (frameless, single crisp border on each control) */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {onSearchChange ? (
          <div className={cn('relative w-full min-w-0 sm:w-[250px] lg:w-[290px]', searchClassName)}>
            <Search
              size={14}
              className="text-foreground-muted pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
            />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="border-input-border bg-input text-foreground-base placeholder:text-foreground-muted/75 hover:border-foreground-muted/45 focus:border-primary-600 focus:ring-primary-500/15 h-9 w-full rounded-lg border pl-8 pr-7 text-[13px] outline-none transition-colors focus:ring-2"
            />
            {searchValue ? (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => onSearchChange('')}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 transition-colors"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>
        ) : null}

        {filters}

        {hasActiveFilters && onClearFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
          >
            <X size={12} />
            Xóa lọc
          </button>
        ) : null}
      </div>

      {/* Right: Utility Buttons + Primary CTA */}
      {actions || primaryAction ? (
        <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-1.5 sm:w-auto">
          {actions}
          {primaryAction}
        </div>
      ) : null}
    </div>
  );
}

export function FilterSelectChip({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  ariaLabel: string;
  className?: string;
}) {
  const isActive = Boolean(value);

  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-9 min-w-0 max-w-full cursor-pointer rounded-lg border px-2.5 text-[12.5px] font-medium outline-none transition-colors sm:max-w-[185px]',
        isActive
          ? 'border-primary-600/45 bg-primary-50 text-primary-700 dark:border-primary-400/40 dark:bg-primary-500/15 dark:text-primary-300'
          : 'border-input-border bg-input text-foreground-secondary hover:border-foreground-muted/45 hover:text-foreground-base',
        'focus:border-primary-600 focus:ring-primary-500/15 focus:ring-2',
        className,
      )}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function FilterChip({
  label,
  onRemove,
  className,
}: {
  label: string;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'border-primary-600/30 bg-primary-50 text-primary-700 dark:border-primary-400/35 dark:bg-primary-500/15 dark:text-primary-300 inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium',
        className,
      )}
    >
      <span className="max-w-[180px] truncate">{label}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Bỏ lọc ${label}`}
          className="hover:bg-primary-500/15 rounded p-0.5 transition-colors"
        >
          <X size={11} />
        </button>
      ) : null}
    </span>
  );
}

export const toolbarIconButtonClass =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-input-border bg-background-secondary px-2.5 text-[12.5px] font-medium text-foreground-secondary transition-colors hover:bg-background-tertiary hover:text-foreground-base disabled:cursor-not-allowed disabled:opacity-50';

export const toolbarPrimaryButtonClass =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary-600 px-3 text-[12.5px] font-semibold text-white shadow-xs transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/35 disabled:cursor-not-allowed disabled:opacity-55';

// ── Column Config Popover (Radix) ────────────────────────────────────────────

export function ColumnConfigButton<TId extends string>({
  columns,
  columnOrder,
  visibleColumns,
  onToggle,
  onReorder,
  onReset,
  lockedColumnIds,
}: {
  columns: Array<{ id: TId; label: string }>;
  columnOrder: TId[];
  visibleColumns: Set<TId>;
  onToggle: (id: TId) => void;
  onReorder?: (sourceId: TId, targetId: TId) => void;
  onReset?: () => void;
  lockedColumnIds?: Set<TId>;
}) {
  const [draggingId, setDraggingId] = useState<TId | null>(null);
  const colMap = Object.fromEntries(columns.map((c) => [c.id, c])) as Record<
    TId,
    { id: TId; label: string }
  >;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={toolbarIconButtonClass} title="Tùy chỉnh cột hiển thị">
          <Columns3 size={14} />
          <span className="hidden sm:inline">Cột</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="border-border bg-background-secondary z-50 w-[280px] max-w-[calc(100vw-24px)] rounded-xl border p-2.5 shadow-xl outline-none"
        >
          <div className="border-border mb-2 flex items-center justify-between border-b pb-2">
            <span className="text-foreground-base text-[12.5px] font-semibold">
              Tùy chọn cột hiển thị
            </span>
            {onReset ? (
              <button
                type="button"
                onClick={onReset}
                className="text-foreground-muted hover:text-primary-600 inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors"
              >
                <RotateCcw size={11} />
                Mặc định
              </button>
            ) : null}
          </div>

          <div className="custom-scrollbar max-h-[320px] space-y-1 overflow-y-auto pr-0.5">
            {columnOrder.map((id) => {
              const col = colMap[id];
              if (!col) return null;
              const isLocked = lockedColumnIds?.has(id) ?? false;
              const isChecked = visibleColumns.has(id);

              return (
                <div
                  key={id}
                  draggable={Boolean(onReorder) && !isLocked}
                  onDragStart={() => setDraggingId(id)}
                  onDragEnd={() => setDraggingId(null)}
                  onDragOver={(e) => {
                    if (onReorder) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (!onReorder || !draggingId || draggingId === id) return;
                    onReorder(draggingId, id);
                    setDraggingId(null);
                  }}
                  className={cn(
                    'flex items-center gap-2 rounded-md border px-2 py-1.5 text-[12.5px] transition-colors',
                    draggingId === id
                      ? 'border-primary-500 bg-primary-500/10'
                      : 'hover:bg-background-tertiary border-transparent',
                  )}
                >
                  <span className={isLocked ? 'opacity-55' : undefined}>
                    <TableCheckbox
                      checked={isChecked}
                      readOnly={isLocked}
                      onCheckedChange={() => {
                        if (!isLocked) onToggle(id);
                      }}
                    />
                  </span>
                  <span className="text-foreground-base flex-1 truncate font-medium">
                    {col.label}
                  </span>
                  {onReorder && !isLocked ? (
                    <GripVertical
                      size={13}
                      className="text-foreground-muted shrink-0 cursor-grab"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ── Bulk Action Strip ────────────────────────────────────────────────────────

export function DenseBulkBar({
  selectedCount,
  onClear,
  children,
}: {
  selectedCount: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  if (selectedCount <= 0) return null;

  return (
    <div className="border-primary-500/30 bg-primary-500/[0.07] flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[12.5px]">
      <div className="flex items-center gap-2">
        <span className="text-primary-700 dark:text-primary-300 font-semibold tabular-nums">
          Đã chọn {selectedCount} dòng
        </span>
        <button
          type="button"
          onClick={onClear}
          className="text-foreground-muted hover:text-foreground-base text-[12px] font-medium underline-offset-2 hover:underline"
        >
          Bỏ chọn
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

// ── Reusable States: Skeleton, Empty, Error ──────────────────────────────────

export function TableSkeleton({ rows = 10, columns = 7 }: { rows?: number; columns?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex} className="border-border/60 h-[34px] border-b">
          {Array.from({ length: columns }).map((__, colIndex) => (
            <td key={colIndex} className="px-2.5 py-1.5">
              <div
                className="bg-background-tertiary h-3.5 animate-pulse rounded"
                style={{
                  width:
                    colIndex === 0 ? '20px' : `${55 + ((rowIndex * 17 + colIndex * 23) % 38)}%`,
                }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function EmptyState({
  title = 'Chưa có dữ liệu',
  description = 'Không tìm thấy bản ghi nào phù hợp với điều kiện lọc hiện tại.',
  icon,
  action,
  compact = true,
}: {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-2 px-4 py-10' : 'gap-3 px-6 py-14',
      )}
    >
      <div className="border-border bg-background-tertiary text-foreground-muted flex h-10 w-10 items-center justify-center rounded-xl border">
        {icon ?? <Inbox size={18} strokeWidth={1.75} />}
      </div>
      <div className="space-y-0.5">
        <p className="text-foreground-base text-[13.5px] font-semibold">{title}</p>
        <p className="text-foreground-muted max-w-md text-[12.5px]">{description}</p>
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Không thể tải dữ liệu',
  description = 'Đã xảy ra lỗi khi kết nối máy chủ. Vui lòng thử lại.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400">
        <AlertCircle size={18} />
      </div>
      <div className="space-y-0.5">
        <p className="text-foreground-base text-[13.5px] font-semibold">{title}</p>
        <p className="text-foreground-muted max-w-md text-[12.5px]">{description}</p>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={cn(toolbarIconButtonClass, 'mt-1')}>
          <RefreshCw size={13} />
          Thử lại
        </button>
      ) : null}
    </div>
  );
}

// ── Sticky Table Footer (Summary + Compact Pagination) ───────────────────────

export interface StickyTableFooterProps {
  page: number;
  totalPages: number;
  pageSize: number;
  total: number;
  rangeStart: number;
  rangeEnd: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  summarySlot?: React.ReactNode;
}

export function StickyTableFooter({
  page,
  totalPages,
  pageSize,
  total,
  rangeStart,
  rangeEnd,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [20, 50, 100],
  summarySlot,
}: StickyTableFooterProps) {
  const safeTotalPages = Math.max(1, totalPages);

  return (
    <div className="border-border bg-background-secondary text-foreground-muted sticky bottom-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[12px]">
      {/* Left: Quick summary */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {summarySlot ?? (
          <span>
            Tổng{' '}
            <strong className="text-foreground-base font-semibold tabular-nums">{total}</strong> bản
            ghi
          </span>
        )}
      </div>

      {/* Right: Compact pagination */}
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-1.5 sm:flex">
          <span>Hiển thị</span>
          <select
            aria-label="Số dòng mỗi trang"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="border-input-border bg-input text-foreground-base focus:border-primary-500 h-7 cursor-pointer rounded-md border px-2 text-[12px] font-medium outline-none"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>

        <span className="tabular-nums">
          {rangeStart}–{rangeEnd} / {total}
        </span>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Trang đầu"
            onClick={() => onPageChange(1)}
            disabled={page <= 1}
            className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronsLeft size={14} />
          </button>
          <button
            type="button"
            aria-label="Trang trước"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
            className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="bg-primary-600 inline-flex h-7 min-w-[28px] items-center justify-center rounded-md px-2 text-[12px] font-semibold tabular-nums text-white">
            {page}
          </span>
          <button
            type="button"
            aria-label="Trang sau"
            onClick={() => onPageChange(Math.min(safeTotalPages, page + 1))}
            disabled={page >= safeTotalPages}
            className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            aria-label="Trang cuối"
            onClick={() => onPageChange(safeTotalPages)}
            disabled={page >= safeTotalPages}
            className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronsRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── DenseDataTable Context (for sticky shadow sync across rows) ──────────────

const DenseTableScrollContext = React.createContext({
  scrolledLeft: false,
  scrolledRight: false,
  selectable: false,
});

export function useDenseTableScroll() {
  return React.useContext(DenseTableScrollContext);
}

export interface DenseDataTableProps<TId extends string = string> {
  columns: DenseColumnDef<TId>[];
  selectable?: boolean;
  allSelected?: boolean;
  onSelectAll?: () => void;
  hasActionsColumn?: boolean;
  actionsLabel?: string;
  actionsWidth?: string;
  isLoading?: boolean;
  isError?: boolean;
  isEmpty?: boolean;
  errorState?: React.ReactNode;
  emptyState?: React.ReactNode;
  skeletonRows?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  tableClassName?: string;
}

export function DenseDataTable<TId extends string = string>({
  columns,
  selectable = false,
  allSelected = false,
  onSelectAll,
  hasActionsColumn = false,
  actionsLabel = 'Thao tác',
  actionsWidth = 'w-[84px]',
  isLoading = false,
  isError = false,
  isEmpty = false,
  errorState,
  emptyState,
  skeletonRows = 10,
  footer,
  children,
  className,
  tableClassName,
}: DenseDataTableProps<TId>) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState({ scrolledLeft: false, scrolledRight: false });

  const updateScrollShadow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nextLeft = el.scrollLeft > 2;
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setScrollState((prev) =>
      prev.scrolledLeft === nextLeft && prev.scrolledRight === nextRight
        ? prev
        : { scrolledLeft: nextLeft, scrolledRight: nextRight },
    );
  }, []);

  useEffect(() => {
    updateScrollShadow();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateScrollShadow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateScrollShadow, columns.length]);

  const totalColSpan = columns.length + (selectable ? 1 : 0) + (hasActionsColumn ? 1 : 0);

  return (
    <DenseTableScrollContext.Provider
      value={{
        scrolledLeft: scrollState.scrolledLeft,
        scrolledRight: scrollState.scrolledRight,
        selectable,
      }}
    >
      <div
        className={cn(
          'border-border bg-background-secondary flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
          className,
        )}
      >
        <div
          ref={scrollRef}
          onScroll={updateScrollShadow}
          className="custom-scrollbar bg-background-secondary min-h-0 min-w-0 flex-1 overflow-auto"
        >
          <table
            className={cn(
              'w-full border-separate border-spacing-0 text-left text-[13px]',
              tableClassName,
            )}
          >
            <thead className="sticky top-0 z-20">
              <tr className="bg-table-header text-table-header-fg h-[36px] text-[11.5px] font-semibold uppercase tracking-[0.03em]">
                {selectable ? (
                  <th className="border-border/75 bg-table-header sticky left-0 z-30 w-10 border-b border-r px-2.5 text-center">
                    {onSelectAll ? (
                      <TableCheckbox checked={allSelected} onCheckedChange={onSelectAll} />
                    ) : null}
                  </th>
                ) : null}

                {columns.map((col) => {
                  const isStickyLeft = col.sticky === 'left';
                  const isStickyRight = col.sticky === 'right';
                  const alignClass =
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left';

                  return (
                    <th
                      key={col.id}
                      className={cn(
                        'border-border/75 bg-table-header whitespace-nowrap border-b border-r px-3 py-0 last:border-r-0',
                        alignClass,
                        getPriorityCellClass(col.priority),
                        col.width,
                        col.minWidth,
                        isStickyLeft &&
                          cn(
                            'sticky z-30',
                            selectable ? 'left-10' : 'left-0',
                            scrollState.scrolledLeft &&
                              'shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)]',
                          ),
                        isStickyRight &&
                          cn(
                            'border-border/75 sticky right-0 z-30 border-l',
                            scrollState.scrolledRight &&
                              'shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]',
                          ),
                        col.headerClassName,
                      )}
                    >
                      {col.label}
                    </th>
                  );
                })}

                {hasActionsColumn ? (
                  <th
                    className={cn(
                      'border-border/75 bg-table-header sticky right-0 z-30 whitespace-nowrap border-b border-l px-2.5 text-center',
                      actionsWidth,
                      scrollState.scrolledRight && 'shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]',
                    )}
                  >
                    {actionsLabel}
                  </th>
                ) : null}
              </tr>
            </thead>

            <tbody className="bg-background-secondary">
              {isLoading ? (
                <TableSkeleton rows={skeletonRows} columns={Math.min(totalColSpan, 8)} />
              ) : isError ? (
                <tr>
                  <td colSpan={totalColSpan} className="p-0">
                    {errorState ?? <ErrorState />}
                  </td>
                </tr>
              ) : isEmpty ? (
                <tr>
                  <td colSpan={totalColSpan} className="p-0">
                    {emptyState ?? <EmptyState />}
                  </td>
                </tr>
              ) : (
                children
              )}
            </tbody>
          </table>
        </div>

        {footer}
      </div>
    </DenseTableScrollContext.Provider>
  );
}

// ── Dense Table Row & Sticky Cell Helpers ────────────────────────────────────

export function getDenseRowClass(selected = false, clickable = true) {
  return cn(
    'group h-[38px] transition-colors',
    clickable && 'cursor-pointer',
    selected
      ? 'bg-table-row-selected hover:bg-table-row-selected-hover'
      : 'bg-background-secondary hover:bg-table-row-hover',
  );
}

export function DenseStickyCheckboxCell({
  checked,
  onCheckedChange,
  selected,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean, shiftKey?: boolean) => void;
  selected?: boolean;
}) {
  return (
    <td
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'border-border/60 sticky left-0 z-10 w-10 border-b border-r px-2.5 py-1.5 text-center transition-colors',
        selected
          ? 'bg-table-row-selected group-hover:bg-table-row-selected-hover'
          : 'bg-background-secondary group-hover:bg-table-row-hover',
      )}
    >
      <TableCheckbox checked={checked} onCheckedChange={onCheckedChange} />
    </td>
  );
}

export function DenseStickyLeftCell({
  children,
  selected,
  className,
}: {
  children: React.ReactNode;
  selected?: boolean;
  className?: string;
}) {
  const { scrolledLeft, selectable } = useDenseTableScroll();

  return (
    <td
      className={cn(
        'border-border/60 sticky z-10 border-b border-r px-2.5 py-1.5 transition-colors',
        selectable ? 'left-10' : 'left-0',
        selected
          ? 'bg-table-row-selected group-hover:bg-table-row-selected-hover'
          : 'bg-background-secondary group-hover:bg-table-row-hover',
        scrolledLeft && 'shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)]',
        className,
      )}
    >
      {children}
    </td>
  );
}

export function DenseStickyRightCell({
  children,
  selected,
  className,
}: {
  children: React.ReactNode;
  selected?: boolean;
  className?: string;
}) {
  const { scrolledRight } = useDenseTableScroll();

  return (
    <td
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'border-border/60 sticky right-0 z-10 border-b border-l px-2 py-1.5 text-center transition-colors',
        selected
          ? 'bg-table-row-selected group-hover:bg-table-row-selected-hover'
          : 'bg-background-secondary group-hover:bg-table-row-hover',
        scrolledRight && 'shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]',
        className,
      )}
    >
      {children}
    </td>
  );
}
