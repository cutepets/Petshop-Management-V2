import type { ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useDataList } from './DataListShell';

interface DataListFilterPanelProps {
  children: ReactNode;
  title?: string;
  onClearAll?: () => void;
}

export function DataListFilterPanel({
  children,
  title = 'Bộ lọc nâng cao',
  onClearAll,
}: DataListFilterPanelProps) {
  const { activePanel } = useDataList();

  if (activePanel !== 'filter') return null;

  return (
    <div className="shrink-0">
      <div className="border-border bg-background-secondary rounded-lg border p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-foreground-base inline-flex items-center gap-2 text-[13px] font-semibold">
            <SlidersHorizontal size={14} className="text-primary-600 dark:text-primary-400" />
            {title}
          </div>
          {onClearAll && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-foreground-muted hover:text-foreground-base text-[12px] font-medium transition-colors"
            >
              Xóa tất cả
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
      </div>
    </div>
  );
}

// Reusable filter field wrapper with pin support
interface FilterFieldProps {
  label: ReactNode;
  children: ReactNode;
}

export function FilterField({ label, children }: FilterFieldProps) {
  return (
    <label className="space-y-1.5">
      <span className="text-foreground-muted flex items-center justify-between gap-2 text-[12px] font-medium">
        {label}
      </span>
      {children}
    </label>
  );
}

// Standard select style for filter fields
export const filterSelectClass =
  'h-9 w-full rounded-lg border border-input-border bg-input px-2.5 text-[13px] text-foreground-base outline-none transition-colors hover:border-foreground-muted/45 focus:border-primary-600 focus:ring-2 focus:ring-primary-500/15';

// Standard input style for filter fields
export const filterInputClass =
  'h-9 w-full rounded-lg border border-input-border bg-input px-2.5 text-[13px] text-foreground-base outline-none transition-colors hover:border-foreground-muted/45 focus:border-primary-600 focus:ring-2 focus:ring-primary-500/15';
