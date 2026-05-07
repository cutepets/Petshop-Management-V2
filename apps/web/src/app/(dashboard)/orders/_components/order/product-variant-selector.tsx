'use client'

import Image from 'next/image'
import { X } from 'lucide-react'
import { buildProductVariantName } from '@petshop/shared'
import { formatCurrency } from '@/lib/utils'

interface ProductVariant {
  id: string
  name: string
  displayName?: string | null
  variantLabel?: string | null
  unitLabel?: string | null
  sku?: string | null
  barcode?: string | null
  image?: string | null
  price?: number | null
  sellingPrice?: number | null
  stock?: number | null
  availableStock?: number | null
}

interface ProductVariantSelectorProps {
  isOpen: boolean
  productName: string
  variants: ProductVariant[]
  onSelect: (variant: ProductVariant) => void
  onClose: () => void
}

export function ProductVariantSelector({
  isOpen,
  productName,
  variants,
  onSelect,
  onClose,
}: ProductVariantSelectorProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="app-modal-overlay absolute inset-0" onClick={onClose} />
      <div className="border-border bg-background relative z-10 w-full max-w-md rounded-2xl border shadow-2xl">
        <div className="border-border flex items-center justify-between border-b px-5 py-4">
          <div className="flex-1">
            <h3 className="text-foreground text-lg font-semibold">Ch?n phi?n b?n</h3>
            <p className="text-foreground-muted mt-0.5 text-sm">{productName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-foreground-muted hover:bg-background-secondary hover:text-foreground flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {variants.map((variant) => {
            const displayName =
              variant.displayName ??
              buildProductVariantName(productName, variant.variantLabel, variant.unitLabel) ??
              variant.name
            const metaLabel = [
              variant.variantLabel,
              variant.unitLabel,
              variant.sku || 'Kh?ng c? m? SKU',
            ]
              .filter(Boolean)
              .join(' ? ')

            return (
              <button
                key={variant.id}
                type="button"
                onClick={() => onSelect(variant)}
                className="hover:bg-background-secondary flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors"
              >
                {variant.image ? (
                  <div className="border-border h-12 w-12 shrink-0 overflow-hidden rounded-lg border">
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
                  <div className="border-border bg-background-secondary flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border">
                    <span className="text-foreground-muted text-xs font-medium">?nh</span>
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="text-foreground truncate font-medium">{displayName}</div>
                  <div className="text-foreground-muted mt-0.5 text-xs">{metaLabel}</div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="text-primary-500 font-semibold">
                    {formatCurrency(Number(variant.sellingPrice ?? variant.price ?? 0))}
                  </div>
                  {variant.availableStock !== undefined && variant.availableStock !== null && (
                    <div
                      className={`mt-0.5 text-xs ${
                        variant.availableStock > 0 ? 'text-emerald-600' : 'text-red-500'
                      }`}
                    >
                      {variant.availableStock > 0 ? `C?n ${variant.availableStock}` : 'H?t h?ng'}
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>

        <div className="border-border border-t px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="border-border bg-background-secondary text-foreground hover:bg-background-tertiary w-full rounded-xl border py-2.5 text-sm font-medium transition-colors"
          >
            Hủy
          </button>
        </div>
      </div>
    </div>
  )
}
