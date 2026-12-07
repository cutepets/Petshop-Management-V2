'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, ArrowDownRight, RefreshCcw, Package } from 'lucide-react';
import Link from 'next/link';
import dayjs from 'dayjs';
import { useRouter } from 'next/navigation';
import { resolveProductVariantLabels } from '@petshop/shared';
import { stockApi } from '@/lib/api/stock.api';
import { inventoryApi } from '@/lib/api/inventory.api';
import { getDisplayBranchStocks, sumBranchStockRows } from '@/lib/inventory-conversion-stock';
import { uiButtonSecondaryClass } from '@/components/ui/form-layout';

function getCurrentStock(product: any, productVariantId?: string | null) {
  return sumBranchStockRows(
    getDisplayBranchStocks(product, productVariantId ?? null) as any[],
    'stock',
  );
}

function getVariant(product: any, productVariantId?: string | null) {
  if (!productVariantId || !Array.isArray(product?.variants)) return null;
  return product.variants.find((item: any) => item?.id === productVariantId) ?? null;
}

export function StockTransactionHistory({
  productId,
  productVariantId,
  branchId,
  variantScope,
}: {
  productId: string;
  productVariantId?: string | null;
  branchId?: string | null;
  variantScope?: 'base';
}) {
  const router = useRouter();

  const { data: productResponse, isLoading: isLoadingProduct } = useQuery({
    queryKey: ['product', productId],
    queryFn: () => inventoryApi.getProduct(productId),
  });

  const { data: transactionResponse, isLoading: isLoadingTransactions } = useQuery({
    queryKey: [
      'transactions',
      productId,
      productVariantId ?? variantScope ?? 'all',
      branchId ?? 'all',
    ],
    queryFn: () =>
      stockApi.getTransactions(productId, {
        variantId: productVariantId || undefined,
        variantScope,
        branchId: branchId || undefined,
      }),
  });

  const product = (productResponse as any)?.data;
  const transactions = Array.isArray((transactionResponse as any)?.data)
    ? (transactionResponse as any).data
    : [];
  const variant = useMemo(() => getVariant(product, productVariantId), [product, productVariantId]);
  const currentStock = product ? getCurrentStock(product, productVariantId) : 0;
  const displayName = product
    ? variant
      ? resolveProductVariantLabels(product.name, variant).displayName ||
        `${product.name} - ${variant.sku || 'Phiên bản'}`
      : product.name
    : '';

  if (isLoadingProduct || isLoadingTransactions) {
    return (
      <div className="text-foreground-muted animate-pulse p-8 text-center text-sm">
        Đang tải lịch sử...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="border-error/20 bg-error/5 text-error rounded-xl border p-8 text-center text-sm">
        Không tìm thấy mặt hàng này.
      </div>
    );
  }

  const getTransactionIcon = (type: string) => {
    switch (type) {
      case 'IN':
        return (
          <div className="bg-success/10 text-success flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
            <ArrowUpRight size={13} />
          </div>
        );
      case 'OUT':
        return (
          <div className="bg-error/10 text-error flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
            <ArrowDownRight size={13} />
          </div>
        );
      case 'ADJUST':
        return (
          <div className="bg-warning/10 text-warning flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
            <RefreshCcw size={13} />
          </div>
        );
      default:
        return (
          <div className="bg-background-tertiary text-foreground-muted flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
            <Package size={13} />
          </div>
        );
    }
  };

  const getTransactionLabel = (type: string) => {
    switch (type) {
      case 'IN':
        return <span className="text-success font-semibold">Nhập kho</span>;
      case 'OUT':
        return <span className="text-error font-semibold">Xuất / Bán hàng</span>;
      case 'ADJUST':
        return <span className="text-warning font-semibold">Điều chỉnh kho</span>;
      default:
        return <span>{type}</span>;
    }
  };

  const getDisplayQuantity = (transaction: any, signed = false) => {
    const actionQuantity = Number(transaction.actionQuantity ?? transaction.quantity ?? 0);
    const sourceQuantity = Number(transaction.sourceQuantity ?? transaction.quantity ?? 0);
    const formattedAction = Number.isFinite(actionQuantity) ? actionQuantity : 0;
    const formattedSource = Number.isFinite(sourceQuantity) ? sourceQuantity : 0;
    const displayAction = signed ? formattedAction : Math.abs(formattedAction);
    const displaySource = signed ? formattedSource : Math.abs(formattedSource);

    if (transaction.conversionRate && displayAction !== displaySource) {
      return `${displayAction} = ${displaySource}`;
    }

    return `${displayAction}`;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="border-border bg-background-secondary shadow-xs flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className={`${uiButtonSecondaryClass} h-8 px-2.5`}
          >
            <ArrowLeft size={15} />
            Quay lại
          </button>
          <div className="min-w-0">
            <h1 className="text-foreground-base truncate text-base font-bold">Lịch sử kho</h1>
            <p className="text-foreground-muted truncate text-xs">
              {displayName} (Tồn hiện tại:{' '}
              <strong className="text-primary-600 dark:text-primary-400 tabular-nums">
                {currentStock}
              </strong>
              )
            </p>
          </div>
        </div>
        <div className="text-foreground-muted text-xs tabular-nums">
          Tổng <strong className="text-foreground-base">{transactions.length}</strong> giao dịch
        </div>
      </div>

      <div className="border-border bg-background-secondary shadow-xs flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border">
        <div className="custom-scrollbar min-w-0 flex-1 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-[13px]">
            <thead className="bg-background-tertiary sticky top-0 z-10 shadow-[0_1px_0_var(--color-border)]">
              <tr className="border-border text-foreground-secondary h-9 border-b text-left text-[11.5px] font-bold uppercase tracking-wider">
                <th className="px-3 py-2">Loại giao dịch</th>
                <th className="px-3 py-2 text-right">Số lượng biến động</th>
                <th className="px-3 py-2">Mã tham chiếu</th>
                <th className="px-3 py-2">Ghi chú</th>
                <th className="px-3 py-2 text-right">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-border/60 bg-background-secondary divide-y">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-foreground-muted px-4 py-12 text-center text-sm">
                    Chưa có lịch sử giao dịch cho mặt hàng này.
                  </td>
                </tr>
              ) : (
                transactions.map((transaction: any) => (
                  <tr
                    key={transaction.id}
                    className="hover:bg-background-tertiary/60 h-9 transition-colors"
                  >
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        {getTransactionIcon(transaction.type)}
                        {getTransactionLabel(transaction.type)}
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {transaction.type === 'IN' && (
                        <span className="text-success">+{getDisplayQuantity(transaction)}</span>
                      )}
                      {transaction.type === 'OUT' && (
                        <span className="text-error">-{getDisplayQuantity(transaction)}</span>
                      )}
                      {transaction.type === 'ADJUST' && (
                        <span className="text-warning">
                          {getDisplayQuantity(transaction, true)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-xs">
                      {transaction.referenceId ? (
                        transaction.type === 'IN' ? (
                          <Link
                            href={`/inventory/receipts/${transaction.referenceId}`}
                            className="text-primary-600 dark:text-primary-400 hover:underline"
                          >
                            {transaction.referenceId}
                          </Link>
                        ) : (
                          transaction.referenceId
                        )
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="text-foreground-secondary px-3 py-1.5">
                      {transaction.reason || '-'}
                    </td>
                    <td className="text-foreground-muted px-3 py-1.5 text-right tabular-nums">
                      {dayjs(transaction.createdAt).format('DD/MM/YYYY HH:mm')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
