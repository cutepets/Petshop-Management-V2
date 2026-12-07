'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Columns3, Search, SlidersHorizontal, X } from 'lucide-react';
import { useDataList } from './DataListShell';

interface DataListToolbarProps {
  // Search
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchClassName?: string;

  // Total count slot (shown below search bar)
  totalSlot?: ReactNode;

  // Inline filter pills (pinnable selects)
  filterSlot?: ReactNode;

  // Column panel content (rendered inside the dropdown)
  columnPanelContent?: ReactNode;

  // Extra action buttons (e.g. "Thêm sản phẩm")
  extraActions?: ReactNode;

  // Toggle visibility of toolbar buttons
  showFilterToggle?: boolean;
  showColumnToggle?: boolean;
}

export function DataListToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  searchClassName,
  totalSlot,
  filterSlot,
  columnPanelContent,
  extraActions,
  showFilterToggle = true,
  showColumnToggle = true,
}: DataListToolbarProps) {
  const { activePanel, togglePanel } = useDataList();
  const columnButtonRef = useRef<HTMLButtonElement | null>(null);
  const [columnPanelPosition, setColumnPanelPosition] = useState<{
    top: number;
    right: number;
  } | null>(null);

  useEffect(() => {
    if (activePanel !== 'column') {
      setColumnPanelPosition(null);
      return;
    }

    const updatePosition = () => {
      const rect = columnButtonRef.current?.getBoundingClientRect();
      if (!rect) return;

      setColumnPanelPosition({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [activePanel]);

  const hasRightControls = showFilterToggle || showColumnToggle || Boolean(extraActions);

  return (
    <div className="w-full min-w-0 shrink-0">
      <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        {/* Left: Search (single crisp border) + inline filter selects */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {onSearchChange ? (
            <div
              className={`relative w-full min-w-0 sm:w-[250px] lg:w-[290px] ${searchClassName ?? ''}`}
            >
              <Search
                size={14}
                className="text-foreground-muted pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
              />
              <input
                type="text"
                value={searchValue ?? ''}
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

          {filterSlot}
        </div>

        {/* Right: Utility buttons + primary actions */}
        {hasRightControls ? (
          <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-1.5 sm:w-auto">
            {showFilterToggle ? (
              <button
                type="button"
                onClick={() => togglePanel('filter')}
                className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors ${
                  activePanel === 'filter'
                    ? 'border-primary-600/45 bg-primary-50 text-primary-700 dark:border-primary-400/40 dark:bg-primary-500/15 dark:text-primary-300'
                    : 'border-input-border bg-background-secondary text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base'
                }`}
              >
                <SlidersHorizontal size={14} />
                <span>Lọc</span>
              </button>
            ) : null}

            {showColumnToggle ? (
              <div className="relative">
                <button
                  ref={columnButtonRef}
                  type="button"
                  onClick={() => togglePanel('column')}
                  className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors ${
                    activePanel === 'column'
                      ? 'border-primary-600/45 bg-primary-50 text-primary-700 dark:border-primary-400/40 dark:bg-primary-500/15 dark:text-primary-300'
                      : 'border-input-border bg-background-secondary text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base'
                  }`}
                >
                  <Columns3 size={14} />
                  <span className="hidden sm:inline">Cột</span>
                </button>

                {activePanel === 'column' && columnPanelContent && columnPanelPosition
                  ? createPortal(
                      <div
                        className="fixed z-50"
                        style={{ top: columnPanelPosition.top, right: columnPanelPosition.right }}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        {columnPanelContent}
                      </div>,
                      document.body,
                    )
                  : null}
              </div>
            ) : null}

            {extraActions}
          </div>
        ) : null}
      </div>
      {totalSlot}
    </div>
  );
}

// ─── Toolbar Select Helper ────────────────────────────────────────────────────
// Aligned 1:1 with FilterSelectChip in DenseDataTable

export const toolbarSelectClass =
  'h-9 min-w-0 max-w-full sm:max-w-[185px] cursor-pointer rounded-lg border border-input-border bg-input px-2.5 text-[12.5px] font-medium text-foreground-secondary outline-none transition-colors hover:border-foreground-muted/45 hover:text-foreground-base focus:border-primary-600 focus:ring-2 focus:ring-primary-500/15';
