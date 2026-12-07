'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BarChart2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { inventoryApi } from '@/lib/api/inventory.api';

interface StockPopoverProps {
  productId: string;
  productName: string;
  sku?: string;
  branchStocks?: any[];
  totalStock?: number | null;
  totalTrading?: number | null;
}

function computeBranchRow(bs: any) {
  const stock = Number(bs.stock ?? 0);
  const trading = Number(bs.trading ?? bs.tradingStock ?? 0);
  const reserved = Number(bs.reservedStock ?? bs.reserved ?? 0);
  const available =
    bs.availableStock !== undefined && bs.availableStock !== null
      ? Number(bs.availableStock)
      : stock - reserved - trading;
  return {
    branchName: bs.branchName ?? bs.branch?.name ?? 'Chi nhánh',
    stock,
    available: Math.max(0, available),
    trading: trading > 0 ? trading : null,
  };
}

function NumCell({
  value,
  highlight = false,
  dimZero = false,
}: {
  value: number | null;
  highlight?: boolean;
  dimZero?: boolean;
}) {
  if (value === null || value === undefined) {
    return <span className="text-foreground-muted/50 text-right text-[12px]">—</span>;
  }
  const isZero = value === 0;
  return (
    <span
      className={`text-right text-[12px] font-semibold tabular-nums ${
        highlight
          ? isZero
            ? 'text-foreground-muted'
            : 'text-primary-600 dark:text-primary-400'
          : dimZero && isZero
            ? 'text-foreground-muted'
            : 'text-foreground-base'
      }`}
    >
      {value}
    </span>
  );
}

export function StockBranchPopover({
  productId,
  productName,
  sku,
  branchStocks = [],
  totalStock = null,
}: StockPopoverProps) {
  const rows = branchStocks.map(computeBranchRow);
  const hasTrading = rows.some((r) => r.trading !== null);

  const computedTotalStock =
    totalStock ?? (rows.length > 0 ? rows.reduce((s, r) => s + r.stock, 0) : null);
  const computedTotalAvailable = rows.length > 0 ? rows.reduce((s, r) => s + r.available, 0) : null;
  const computedTotalTrading = hasTrading ? rows.reduce((s, r) => s + (r.trading ?? 0), 0) : null;

  const gridClass = hasTrading
    ? 'grid grid-cols-[minmax(0,1fr)_48px_64px_56px] items-center gap-2'
    : 'grid grid-cols-[minmax(0,1fr)_52px_68px] items-center gap-2';

  return (
    <div className="border-border bg-background-secondary overflow-hidden rounded-xl border shadow-xl">
      <div className="border-border bg-background-base border-b px-3.5 py-2.5">
        <Link
          href={`/inventory/products/${productId}`}
          target="_blank"
          className="text-foreground-base hover:text-primary-600 block cursor-pointer truncate text-[13px] font-bold transition-colors hover:underline"
        >
          {productName}
        </Link>
        {sku ? (
          <div className="text-foreground-muted mt-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wide">
            {sku}
          </div>
        ) : null}
      </div>

      <div className="px-3.5 py-2.5">
        {branchStocks.length > 0 ? (
          <div className="space-y-1 text-[12px]">
            <div
              className={`${gridClass} border-border text-foreground-muted border-b pb-1.5 text-[11px] font-semibold`}
            >
              <span>Chi nhánh</span>
              <span className="text-right">TỒN</span>
              <span className="text-primary-600 dark:text-primary-400 text-right">KHẢ DỤNG</span>
              {hasTrading ? <span className="text-right">ĐỂ BÁN</span> : null}
            </div>

            <div className={`${gridClass} border-border/70 border-b py-1.5`}>
              <span className="text-foreground-base font-semibold">Tổng tồn kho</span>
              <NumCell value={computedTotalStock} />
              <NumCell value={computedTotalAvailable} highlight />
              {hasTrading ? <NumCell value={computedTotalTrading} /> : null}
            </div>

            {rows.map((row, idx) => (
              <div
                key={idx}
                className={`${gridClass} border-border/40 border-b border-dashed py-1 last:border-0`}
              >
                <span className="text-foreground-muted truncate font-medium">{row.branchName}</span>
                <NumCell value={row.stock} dimZero />
                <NumCell value={row.available} highlight />
                {hasTrading ? <NumCell value={row.trading} /> : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-foreground-muted flex items-center justify-between text-[12px]">
            <span>Chưa có dữ liệu tồn kho</span>
            <Link
              href={`/inventory/products/${productId}`}
              target="_blank"
              className="text-primary-600 dark:text-primary-400 hover:underline"
            >
              Xem sản phẩm →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

interface OrderStockPopoverProps {
  item: any;
}

function OrderStockPopoverInner({ item }: OrderStockPopoverProps) {
  const [isVisible, setIsVisible] = useState(false);

  const productId = item.productId as string;
  const { data: productDetail } = useQuery({
    queryKey: ['inventory-product-stock', productId],
    queryFn: () => inventoryApi.getProduct(productId),
    enabled: isVisible,
    staleTime: 60_000,
  });

  const branchStocks: any[] = Array.isArray(productDetail?.branchStocks)
    ? productDetail.branchStocks
    : Array.isArray(item.branchStocks)
      ? item.branchStocks
      : [];
  const totalStock =
    productDetail?.totalStock ?? productDetail?.stock ?? item.totalStock ?? item.stock ?? null;

  return (
    <div
      className="group/stock z-60 relative ml-1 flex shrink-0"
      onMouseEnter={() => setIsVisible(true)}
    >
      <BarChart2
        size={13}
        className="text-foreground-muted group-hover/stock:text-primary-600 cursor-help opacity-0 transition-all group-hover:opacity-100"
      />
      <div className="z-100 pointer-events-none invisible absolute left-1/2 top-full mt-2 w-[330px] -translate-x-1/2 opacity-0 transition-all duration-150 before:absolute before:-top-4 before:left-0 before:h-4 before:w-full group-hover/stock:pointer-events-auto group-hover/stock:visible group-hover/stock:opacity-100">
        <StockBranchPopover
          productId={item.productId}
          productName={item.description}
          sku={item.sku || item.productVariantId}
          branchStocks={branchStocks}
          totalStock={totalStock}
        />
      </div>
    </div>
  );
}

export function OrderStockPopover({ item }: OrderStockPopoverProps) {
  if (!item.productId || item.type === 'hotel' || item.type === 'grooming') return null;
  return <OrderStockPopoverInner item={item} />;
}
