'use client';

import type { ReactNode } from 'react';
import { useId } from 'react';
import { useDataList } from './DataListShell';
import { TableCheckbox } from './TableCheckbox';

interface ColDef {
  id: string;
  label: string;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
}

interface DataListTableProps {
  columns: ColDef[];
  isLoading?: boolean;
  isEmpty?: boolean;
  emptyText?: string;
  loadingText?: string;
  bulkBar?: ReactNode;
  allSelected?: boolean;
  someSelected?: boolean;
  onSelectAll?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

function normalizeColumnToken(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function inferColumnAlign(col: ColDef): ColDef['align'] {
  if (col.align) return col.align;

  const token = normalizeColumnToken(`${col.id} ${col.label}`);
  const looksLikeMoney =
    /(amount|price|cost|debt|salary|spent|paid|total|revenue|commission|discount|fee)/.test(
      token,
    ) || /(gia|tien|luong|no|cong no|chi tieu|doanh thu|hoa hong|tong tien|thanh tien)/.test(token);

  return looksLikeMoney ? 'right' : undefined;
}

export function DataListTable({
  columns,
  isLoading = false,
  isEmpty = false,
  emptyText = 'Không có dữ liệu phù hợp.',
  loadingText = 'Đang tải dữ liệu...',
  bulkBar,
  allSelected = false,
  onSelectAll,
  children,
  footer,
  className,
}: DataListTableProps) {
  const { variant } = useDataList();
  const colSpan = columns.length + 1;
  const isPageVariant = variant === 'page';
  const tableScopeClass = `data-list-table-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const bodyColumnOffset = 1;
  const rightAlignedBodySelectors = columns
    .map((col, index) =>
      inferColumnAlign(col) === 'right'
        ? `.${tableScopeClass} tbody tr > td:nth-child(${index + 1 + bodyColumnOffset})`
        : null,
    )
    .filter(Boolean)
    .join(', ');

  const scopedStyles = [
    rightAlignedBodySelectors ? `${rightAlignedBodySelectors}{text-align:right}` : '',
    `.${tableScopeClass} tbody tr:hover{background-color:var(--table-row-hover-bg,#f8fafc)}`,
    `.${tableScopeClass} tbody tr[data-selected="true"]{background-color:var(--table-row-selected-bg,#edf7f1)}`,
    `.${tableScopeClass} tbody tr[data-selected="true"]:hover{background-color:var(--table-row-selected-hover-bg,#e2f2e8)}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div
      className={`${tableScopeClass} border-border flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden rounded-lg border shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
        isPageVariant ? 'bg-background-secondary' : 'bg-card'
      } ${className ?? ''}`}
    >
      <style>{scopedStyles}</style>
      <div className="custom-scrollbar bg-background-secondary min-h-0 w-full min-w-0 flex-1 overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
          <thead className="sticky top-0 z-20">
            {bulkBar ? (
              <tr className="bg-table-row-selected h-[36px]">
                <th colSpan={Math.max(colSpan, 1)} className="border-border border-b p-0 text-left">
                  {bulkBar}
                </th>
              </tr>
            ) : (
              <tr className="bg-table-header text-table-header-fg h-[36px] text-[11.5px] font-semibold uppercase tracking-[0.03em]">
                <th className="border-border/75 bg-table-header w-10 whitespace-nowrap border-b border-r px-3 py-0 text-center">
                  {onSelectAll ? (
                    <TableCheckbox checked={allSelected} onCheckedChange={onSelectAll} />
                  ) : null}
                </th>

                {columns.map((col) => {
                  const align = inferColumnAlign(col);
                  return (
                    <th
                      key={col.id}
                      className={`border-border/75 bg-table-header whitespace-nowrap border-b border-r px-3 py-0 last:border-r-0 ${
                        align === 'right'
                          ? 'text-right'
                          : align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      } ${col.width ?? ''} ${col.minWidth ?? ''}`}
                    >
                      {col.label}
                    </th>
                  );
                })}
              </tr>
            )}
          </thead>

          <tbody className="divide-border/60 bg-background-secondary divide-y">
            {isLoading ? (
              <tr>
                <td
                  colSpan={Math.max(colSpan, 1)}
                  className="text-foreground-muted px-4 py-12 text-center text-[13px]"
                >
                  {loadingText}
                </td>
              </tr>
            ) : isEmpty ? (
              <tr>
                <td
                  colSpan={Math.max(colSpan, 1)}
                  className="text-foreground-muted px-4 py-12 text-center text-[13px]"
                >
                  {emptyText}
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
  );
}
