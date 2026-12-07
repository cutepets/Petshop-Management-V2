'use client';

import { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useDataList } from './DataListShell';

interface DataListPaginationProps {
  page: number;
  totalPages: number;
  pageSize: number;
  total: number;
  rangeStart: number;
  rangeEnd: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  totalItemText?: ReactNode;
  attachedToTable?: boolean;
}

export function DataListPagination({
  page,
  totalPages,
  pageSize,
  total,
  rangeStart,
  rangeEnd,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50, 100],
  totalItemText,
  attachedToTable = false,
}: DataListPaginationProps) {
  const { variant } = useDataList();
  const isPageVariant = variant === 'page';
  const safeTotalPages = Math.max(1, totalPages);

  return (
    <div
      className={
        isPageVariant
          ? `${attachedToTable ? '' : '-mt-2 rounded-b-lg border-x border-b shadow-[0_1px_2px_rgba(15,23,42,0.04)]'} border-border bg-background-secondary text-foreground-muted flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[12px]`
          : 'border-border bg-background-secondary text-foreground-muted flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[12px]'
      }
    >
      {/* Left: Total summary */}
      <div className="text-foreground-muted flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {totalItemText ?? (
          <span>
            Tổng{' '}
            <strong className="text-foreground-base font-semibold tabular-nums">{total}</strong> bản
            ghi
          </span>
        )}
      </div>

      {/* Right: Compact pagination aligned 1:1 with StickyTableFooter */}
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-1.5 sm:flex">
          <span>Hiển thị</span>
          <select
            aria-label="Số dòng mỗi trang"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="border-input-border bg-input text-foreground-base focus:border-primary-600 h-7 cursor-pointer rounded-md border px-2 text-[12px] font-medium outline-none"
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
