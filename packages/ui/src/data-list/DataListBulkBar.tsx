import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { TableCheckbox } from './TableCheckbox';

interface DataListBulkBarProps {
  selectedCount: number;
  onClear: () => void;
  children: ReactNode;
}

export function DataListBulkBar({ selectedCount, onClear, children }: DataListBulkBarProps) {
  return (
    <div className="bg-table-row-selected flex h-[36px] w-full shrink-0 items-center gap-2.5 overflow-x-auto whitespace-nowrap px-3 text-[12.5px]">
      <div className="text-primary-700 dark:text-primary-300 inline-flex items-center gap-2.5">
        <TableCheckbox checked onCheckedChange={onClear} />
        <span className="font-semibold tabular-nums">Đã chọn {selectedCount}</span>
      </div>

      <button
        type="button"
        onClick={onClear}
        aria-label="Bỏ chọn"
        className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors"
      >
        <X size={13} />
      </button>

      <div className="bg-border h-4 w-px" />

      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}
