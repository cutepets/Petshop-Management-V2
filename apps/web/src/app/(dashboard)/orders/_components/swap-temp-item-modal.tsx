'use client';

import { useState, useEffect } from 'react';
import { ArrowLeftRight, Search, AlertCircle, Loader2, Package2 } from 'lucide-react';
import { buildProductVariantName, resolveProductVariantLabels } from '@petshop/shared';
import { formatCurrency } from '@/lib/utils';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { orderApi } from '@/lib/api/order.api';
import { toast } from 'sonner';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiInputClass } from '@/components/ui/form-layout';

interface SwapTempItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  itemId: string;
  itemDescription: string;
  targetUnitPrice: number;
  onSuccess?: () => void;
}

export function SwapTempItemModal({
  isOpen,
  onClose,
  orderId,
  itemId,
  itemDescription,
  targetUnitPrice,
  onSuccess,
}: SwapTempItemModalProps) {
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();

  const { data: catalogData, isLoading: catalogLoading } = useQuery({
    queryKey: ['pos-catalog-for-swap'],
    queryFn: () => orderApi.getCatalog(),
    enabled: isOpen,
    staleTime: 60_000,
  });

  const swapMutation = useMutation({
    mutationFn: ({ variantId, productId }: { variantId: string; productId: string }) =>
      orderApi.swapTempItem(orderId, itemId, {
        realProductId: productId,
        realProductVariantId: variantId,
      }),
    onSuccess: (updatedOrder) => {
      toast.success('Đã đổi sang sản phẩm thật');
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.setQueriesData(
        { predicate: (query) => query.queryKey[0] === 'order' },
        (previous) => {
          if (!previous || typeof previous !== 'object') return previous;
          const cachedOrder = previous as Record<string, any>;
          const cachedId = String(cachedOrder.id ?? '');
          const cachedNumber = String(cachedOrder.orderNumber ?? '');
          const nextId = String((updatedOrder as any)?.id ?? '');
          const nextNumber = String((updatedOrder as any)?.orderNumber ?? '');

          if (!nextId && !nextNumber) return previous;
          if (
            cachedId === nextId ||
            cachedId === nextNumber ||
            cachedNumber === nextId ||
            cachedNumber === nextNumber
          ) {
            return updatedOrder;
          }
          return previous;
        },
      );
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'order' });
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'order-timeline',
      });
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'order-payment-intents',
      });
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message ?? 'Không thể đổi sản phẩm';
      toast.error(msg);
    },
  });

  useEffect(() => {
    if (isOpen) setSearch('');
  }, [isOpen]);

  const products: any[] = catalogData?.products ?? [];

  const allVariants: {
    id: string;
    productId: string;
    name: string;
    displayName: string;
    variantLabel?: string | null;
    unitLabel?: string | null;
    productName: string;
    sku?: string;
    price: number;
    image?: string;
  }[] = [];
  for (const product of products) {
    if (product.variants?.length > 0) {
      for (const v of product.variants) {
        const labels = resolveProductVariantLabels(product.name, v);
        const displayName =
          labels.displayName ||
          buildProductVariantName(product.name, labels.variantLabel, labels.unitLabel) ||
          v.name;

        allVariants.push({
          id: v.id,
          productId: product.id,
          name: v.name,
          displayName,
          variantLabel: labels.variantLabel,
          unitLabel: labels.unitLabel,
          productName: product.name,
          sku: v.sku,
          price: v.price ?? product.price,
          image: v.image ?? product.image,
        });
      }
    } else {
      allVariants.push({
        id: product.id,
        productId: product.id,
        name: product.name,
        displayName: product.name,
        productName: product.name,
        sku: product.variants?.[0]?.sku,
        price: product.price,
        image: product.image,
      });
    }
  }

  const q = search.trim().toLowerCase();

  const displayList = allVariants.filter((v) => {
    if (Math.abs(v.price - targetUnitPrice) > 0.01) return false;
    if (!q) return true;
    return (
      v.productName.toLowerCase().includes(q) ||
      v.name.toLowerCase().includes(q) ||
      v.displayName.toLowerCase().includes(q) ||
      (v.variantLabel ?? '').toLowerCase().includes(q) ||
      (v.unitLabel ?? '').toLowerCase().includes(q) ||
      (v.sku ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !swapMutation.isPending) onClose();
      }}
      title="Đổi sang sản phẩm thật"
      description={`SP tạm: ${itemDescription}`}
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <ArrowLeftRight size={17} />
        </div>
      }
      maxWidth="lg"
    >
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2.5">
          <AlertCircle size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-[12.5px] text-amber-700 dark:text-amber-300">
            Chỉ hiển thị sản phẩm có giá bằng đúng{' '}
            <span className="font-bold tabular-nums">{formatCurrency(targetUnitPrice)}</span>. Điều
            kiện này bắt buộc để không thay đổi tổng đơn.
          </p>
        </div>

        <div className="relative">
          <Search
            size={14}
            className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          />
          <input
            autoFocus
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên hoặc SKU..."
            className={`${uiInputClass} pl-8`}
          />
        </div>

        <div className="custom-scrollbar max-h-[360px] space-y-1.5 overflow-y-auto pr-0.5">
          {catalogLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 size={22} className="text-primary-500 animate-spin" />
            </div>
          ) : displayList.length === 0 ? (
            <div className="text-foreground-muted flex flex-col items-center justify-center py-10">
              <AlertCircle size={24} className="mb-2 opacity-50" />
              <p className="text-foreground-base text-[13.5px] font-semibold">
                Không tìm thấy sản phẩm
              </p>
              <p className="mt-0.5 text-[12px]">có giá {formatCurrency(targetUnitPrice)}</p>
            </div>
          ) : (
            displayList.map((variant, idx) => (
              <button
                key={`${variant.id}-${idx}`}
                type="button"
                disabled={swapMutation.isPending}
                onClick={() =>
                  swapMutation.mutate({ variantId: variant.id, productId: variant.productId })
                }
                className="border-border bg-background-base hover:border-primary-500/50 hover:bg-primary-500/[0.04] flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-50"
              >
                <div className="border-border bg-background-tertiary text-foreground-muted flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
                  {variant.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={variant.image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Package2 size={16} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-foreground-base truncate text-[13.5px] font-semibold">
                    {variant.displayName}
                  </div>
                  {variant.variantLabel || variant.unitLabel ? (
                    <div className="text-foreground-muted truncate text-[12px]">
                      {[variant.variantLabel, variant.unitLabel].filter(Boolean).join(' • ')}
                    </div>
                  ) : null}
                  {variant.sku ? (
                    <div className="text-foreground-muted font-mono text-[11px]">{variant.sku}</div>
                  ) : null}
                </div>
                <div className="text-primary-600 dark:text-primary-400 shrink-0 text-[13.5px] font-bold tabular-nums">
                  {formatCurrency(variant.price)}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </AppDialog>
  );
}
