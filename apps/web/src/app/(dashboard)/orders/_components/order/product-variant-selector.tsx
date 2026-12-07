'use client';

import Image from 'next/image';
import { buildProductVariantName } from '@petshop/shared';
import { formatCurrency } from '@/lib/utils';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass } from '@/components/ui/form-layout';

interface ProductVariant {
  id: string;
  name: string;
  displayName?: string | null;
  variantLabel?: string | null;
  unitLabel?: string | null;
  sku?: string | null;
  barcode?: string | null;
  image?: string | null;
  price?: number | null;
  sellingPrice?: number | null;
  stock?: number | null;
  availableStock?: number | null;
}

interface ProductVariantSelectorProps {
  isOpen: boolean;
  productName: string;
  variants: ProductVariant[];
  onSelect: (variant: ProductVariant) => void;
  onClose: () => void;
}

export function ProductVariantSelector({
  isOpen,
  productName,
  variants,
  onSelect,
  onClose,
}: ProductVariantSelectorProps) {
  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Chọn phiên bản"
      description={productName}
      maxWidth="md"
      footer={
        <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
          Hủy
        </button>
      }
    >
      <div className="space-y-1.5">
        {variants.map((variant) => {
          const displayName =
            variant.displayName ??
            buildProductVariantName(productName, variant.variantLabel, variant.unitLabel) ??
            variant.name;
          const metaLabel = [
            variant.variantLabel,
            variant.unitLabel,
            variant.sku || 'Không có mã SKU',
          ]
            .filter(Boolean)
            .join(' • ');

          return (
            <button
              key={variant.id}
              type="button"
              onClick={() => onSelect(variant)}
              className="hover:border-border hover:bg-background-base flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors"
            >
              {variant.image ? (
                <div className="border-border h-11 w-11 shrink-0 overflow-hidden rounded-lg border">
                  <Image
                    src={variant.image}
                    alt={displayName}
                    className="h-full w-full object-cover"
                    width={400}
                    height={400}
                    unoptimized
                  />
                </div>
              ) : (
                <div className="border-border bg-background-tertiary flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border">
                  <span className="text-foreground-muted text-[11px] font-medium">Ảnh</span>
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="text-foreground-base truncate text-[13.5px] font-semibold">
                  {displayName}
                </div>
                <div className="text-foreground-muted mt-0.5 truncate text-[12px]">{metaLabel}</div>
              </div>

              <div className="shrink-0 text-right">
                <div className="text-primary-600 dark:text-primary-400 text-[13.5px] font-semibold tabular-nums">
                  {formatCurrency(Number(variant.sellingPrice ?? variant.price ?? 0))}
                </div>
                {variant.availableStock !== undefined && variant.availableStock !== null ? (
                  <div
                    className={`mt-0.5 text-[11.5px] font-medium ${
                      variant.availableStock > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {variant.availableStock > 0 ? `Còn ${variant.availableStock}` : 'Hết hàng'}
                  </div>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </AppDialog>
  );
}
