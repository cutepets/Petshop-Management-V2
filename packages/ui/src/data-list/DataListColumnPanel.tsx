'use client';

import { ArrowUpDown, ChevronDown, GripVertical } from 'lucide-react';
import { TableCheckbox } from './TableCheckbox';
import { useDataList } from './DataListShell';

interface ColumnDef {
  id: string;
  label: string;
}

interface ColumnSortInfo {
  columnId: string | null;
  direction: 'asc' | 'desc' | null;
}

interface DataListColumnPanelProps {
  columns: ColumnDef[];
  columnOrder: string[];
  visibleColumns: Set<string>;
  sortInfo?: ColumnSortInfo;
  sortableColumns?: Set<string>;
  draggingColumnId?: string | null;
  onToggle: (id: string) => void;
  onReorder: (sourceId: string, targetId: string) => void;
  onToggleSort?: (id: string) => void;
  onDragStart?: (id: string) => void;
  onDragEnd?: () => void;
}

export function DataListColumnPanel({
  columns,
  columnOrder,
  visibleColumns,
  sortInfo,
  sortableColumns,
  draggingColumnId,
  onToggle,
  onReorder,
  onToggleSort,
  onDragStart,
  onDragEnd,
}: DataListColumnPanelProps) {
  const { closePanel } = useDataList();

  const columnMap = Object.fromEntries(columns.map((col) => [col.id, col]));

  return (
    <div className="border-border bg-background-secondary w-[calc(100vw-24px)] max-w-[320px] rounded-xl border p-3 shadow-xl">
      <div className="flex items-start justify-between gap-3 px-1">
        <div>
          <div className="text-foreground text-sm font-semibold">Tùy chỉnh hiển thị cột</div>
        </div>
        <button
          type="button"
          onClick={closePanel}
          className="text-foreground-muted hover:text-foreground text-xs"
        >
          Đóng
        </button>
      </div>

      <div className="custom-scrollbar mt-3 max-h-[360px] space-y-2 overflow-y-auto pr-1">
        {columnOrder.map((columnId) => {
          const col = columnMap[columnId];
          if (!col) return null;

          const isSorted = sortInfo?.columnId === columnId && sortInfo?.direction;
          const isSortable = sortableColumns?.has(columnId) ?? false;

          return (
            <div
              key={columnId}
              draggable
              onDragStart={() => onDragStart?.(columnId)}
              onDragEnd={onDragEnd}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (!draggingColumnId || draggingColumnId === columnId) return;
                onReorder(draggingColumnId, columnId);
                onDragEnd?.();
              }}
              className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                draggingColumnId === columnId
                  ? 'border-primary-500 bg-primary-500/10'
                  : 'border-border bg-background hover:bg-background-tertiary'
              }`}
            >
              <TableCheckbox
                checked={visibleColumns.has(columnId)}
                onCheckedChange={() => onToggle(columnId)}
              />
              <span className="text-foreground flex-1 text-sm font-semibold">{col.label}</span>

              {onToggleSort && (
                <button
                  type="button"
                  onClick={() => onToggleSort(columnId)}
                  disabled={!isSortable}
                  className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition-colors ${
                    isSorted
                      ? 'border-primary-600/45 bg-primary-50 text-primary-700 dark:border-primary-400/40 dark:bg-primary-500/15 dark:text-primary-300'
                      : 'border-input-border text-foreground-muted hover:border-primary-600/45 hover:text-foreground-base'
                  } disabled:cursor-not-allowed disabled:opacity-30`}
                >
                  {sortInfo?.columnId === columnId ? (
                    <>
                      <ChevronDown
                        size={14}
                        className={sortInfo.direction === 'asc' ? 'rotate-180' : ''}
                      />
                      <span>{sortInfo.direction === 'asc' ? 'Tăng' : 'Giảm'}</span>
                    </>
                  ) : (
                    <>
                      <ArrowUpDown size={14} />
                      <span>Sort</span>
                    </>
                  )}
                </button>
              )}

              <GripVertical
                size={18}
                className="text-foreground-muted cursor-grab active:cursor-grabbing"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
