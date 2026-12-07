'use client';

import Link from 'next/link';
import { Info } from 'lucide-react';
import type { BranchStock, SelectedItem } from './receipt.types';
import { getVariantSnapshot } from './receipt.utils';

interface StockPopoverProps {
  item: SelectedItem;
  branches: any[];
}

export function StockPopover({ item, branches }: StockPopoverProps) {
  const snapshot = getVariantSnapshot(item);
  const branchStocks: BranchStock[] = Array.isArray(snapshot.branchStocks)
    ? snapshot.branchStocks
    : [];
  const productHref = item.productId ? `/products/${item.productId}` : null;
  const fallback = '—';

  return (
    <div className="group/stock z-60 relative flex shrink-0">
      <Info
        size={15}
        className="text-foreground-muted group-hover/stock:text-primary-500 cursor-help opacity-0 transition-all group-hover:opacity-100"
      />

      <div className="z-100 pointer-events-none invisible absolute left-1/2 top-full mt-2 w-[340px] -translate-x-[40%] opacity-0 transition-all duration-200 before:absolute before:-top-4 before:left-0 before:h-4 before:w-full group-hover/stock:pointer-events-auto group-hover/stock:visible group-hover/stock:opacity-100">
        <div className="border-border bg-background-secondary overflow-hidden rounded-xl border shadow-xl">
          <div className="border-border bg-background-tertiary border-b px-3.5 py-2.5">
            {productHref ? (
              <Link
                href={productHref}
                target="_blank"
                className="text-foreground-base hover:text-primary-500 block cursor-pointer text-[13px] font-bold leading-tight transition-colors hover:underline"
              >
                {snapshot.displayName}
              </Link>
            ) : (
              <div className="text-foreground-base text-[13px] font-bold leading-tight">
                {snapshot.displayName}
              </div>
            )}
            <div className="text-foreground-muted mt-0.5 text-[10px] font-medium uppercase tracking-wide">
              {snapshot.displaySku || snapshot.displayBarcode || 'N/A'}
            </div>
          </div>

          <div className="overflow-x-auto p-2.5">
            <table className="w-full border-collapse whitespace-nowrap text-right text-[12.5px] tabular-nums">
              <thead className="bg-background-tertiary">
                <tr className="border-border text-foreground-secondary border-b text-[11px] font-semibold uppercase tracking-wider">
                  <th className="px-2 py-1.5 text-left">Chi nhánh</th>
                  <th className="px-2 py-1.5">Tồn</th>
                  <th className="text-primary-600 dark:text-primary-400 px-2 py-1.5">Khả dụng</th>
                  <th className="px-2 py-1.5">Đã bán</th>
                </tr>
              </thead>
              <tbody className="divide-border/60 divide-y">
                <tr className="bg-background-tertiary/30 h-8">
                  <td className="text-foreground-base px-2 py-1.5 text-left font-semibold">
                    Tổng tồn kho
                  </td>
                  <td className="text-foreground-base px-2 py-1.5 font-medium">
                    {snapshot.totalStock ?? fallback}
                  </td>
                  <td className="text-primary-600 dark:text-primary-400 px-2 py-1.5 font-bold">
                    {snapshot.totalAvailableStock ?? fallback}
                  </td>
                  <td className="text-foreground-muted px-2 py-1.5">
                    {snapshot.totalTradingStock ?? fallback}
                  </td>
                </tr>

                {branches
                  .filter((b: any) => b.isActive !== false)
                  .map((b: any) => {
                    const bs = branchStocks.find(
                      (s) => s.branchId === b.id || s.branch?.id === b.id,
                    );
                    const stock = bs ? (bs.stock ?? 0) : 0;
                    const reserved = bs ? (bs.reservedStock ?? (bs as any).reserved ?? 0) : 0;
                    const available =
                      bs !== undefined &&
                      bs !== null &&
                      bs.availableStock !== undefined &&
                      bs.availableStock !== null
                        ? bs.availableStock
                        : stock - reserved;

                    return (
                      <tr key={b.id} className="hover:bg-background-tertiary/40 h-8">
                        <td className="text-foreground-secondary max-w-[120px] truncate px-2 py-1.5 text-left font-medium">
                          {b.name}
                        </td>
                        <td className="text-foreground-base px-2 py-1.5">{stock}</td>
                        <td
                          className={`px-2 py-1.5 font-semibold ${
                            available <= 0 ? 'text-error' : 'text-primary-600 dark:text-primary-400'
                          }`}
                        >
                          {available}
                        </td>
                        <td className="text-foreground-muted px-2 py-1.5">{fallback}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
