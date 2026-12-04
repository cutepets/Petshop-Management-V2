import Image from 'next/image'
import { useEffect, useMemo, useState } from 'react'
import { ImagePlus, Package } from 'lucide-react'
import { PriceInput } from './product-form-modal'
import type React from 'react'
import type { ChangeEvent } from 'react'

export interface VariantTableProps {
  generatedVariants: any[]
  priceBooks: any[]
  formData: { unit: string }
  productImage: string | null | undefined
  handleImageChange: (
    e: ChangeEvent<HTMLInputElement>,
    cb: (image: string) => void,
    displayName?: string,
  ) => void
  setVariantImages: React.Dispatch<React.SetStateAction<Record<string, string | null>>>
  clearVariantImage: (imageKey: string) => void
  handleVariantSkuChange: (key: string, value: string) => void
  handleVariantBarcodeChange: (key: string, value: string) => void
  handleVariantUnitChange: (key: string, value: string) => void
  handleVariantWeightChange: (key: string, value: number) => void
  handleVariantMinStockChange: (key: string, value: number) => void
  handleVariantShiftChange: (key: string, value: string) => void
  handleVariantCostPriceChange: (key: string, value: number) => void
  handleVariantPriceBookChange: (key: string, pbId: string, value: number) => void
}

const SHIFTS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].flatMap((day) =>
  ['A', 'B', 'C', 'D'].map((shift) => ({
    value: `${day}_${shift}`,
    label: `${day} - Ca ${shift}`,
  })),
)

export function VariantTable({
  generatedVariants,
  priceBooks,
  formData,
  productImage,
  handleImageChange,
  setVariantImages,
  clearVariantImage,
  handleVariantSkuChange,
  handleVariantBarcodeChange,
  handleVariantUnitChange,
  handleVariantWeightChange,
  handleVariantMinStockChange,
  handleVariantShiftChange,
  handleVariantCostPriceChange,
  handleVariantPriceBookChange,
}: VariantTableProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(generatedVariants[0]?.key ?? null)
  const selectedVariant = useMemo(
    () => generatedVariants.find((variant) => variant.key === selectedKey) ?? generatedVariants[0],
    [generatedVariants, selectedKey],
  )

  useEffect(() => {
    if (!selectedVariant && generatedVariants[0]) setSelectedKey(generatedVariants[0].key)
  }, [generatedVariants, selectedVariant])

  if (!selectedVariant) {
    return (
      <div className="border-border bg-background rounded-xl border p-8 text-center text-sm text-foreground-muted">
        Chưa có phiên bản nào được tạo
      </div>
    )
  }

  return (
    <div className="border-border bg-background grid min-h-[420px] grid-cols-1 overflow-hidden rounded-xl border shadow-sm lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
      <div className="border-border bg-background-secondary/20 border-b lg:border-b-0 lg:border-r">
        <div className="border-border flex items-center justify-between border-b px-4 py-3">
          <div>
            <div className="text-foreground text-xs font-bold uppercase tracking-wider">
              Danh sách phiên bản
            </div>
            <div className="text-foreground-muted mt-1 text-xs">
              {generatedVariants.length} dòng
            </div>
          </div>
          <Package size={17} className="text-primary-500" />
        </div>
        <div className="max-h-[520px] overflow-y-auto p-2">
          {generatedVariants.map((variant) => (
            <div
              key={variant.key}
              onClick={() => setSelectedKey(variant.key)}
              className={`border-border mb-1 flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors last:mb-0 ${
                selectedVariant.key === variant.key
                  ? 'border-primary-500/40 bg-primary-500/10'
                  : 'hover:bg-background-tertiary/70'
              }`}
            >
              <label
                className="border-border bg-background relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border"
                title="Đổi ảnh phiên bản"
                onClick={(event) => event.stopPropagation()}
              >
                {variant.image || productImage ? (
                  <Image
                    src={variant.image || productImage || ''}
                    alt={variant.displayName || variant.name}
                    width={36}
                    height={36}
                    className="h-full w-full object-cover"
                    unoptimized
                  />
                ) : (
                  <ImagePlus size={15} className="text-foreground-muted" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) =>
                    handleImageChange(event, (nextImage) =>
                      setVariantImages((current) => ({
                        ...current,
                        [variant.imageKey]: nextImage,
                      })),
                    variant.displayName || variant.name,
                    )
                  }
                />
              </label>
              <div className="min-w-0 flex-1">
                <div className="text-foreground truncate text-sm font-semibold">
                  {variant.displayName || variant.name}
                </div>
                <div className="text-foreground-muted mt-0.5 truncate text-xs">
                  {variant.isConversion
                    ? [
                        variant.sku,
                        `${variant.conversionRate} ${formData.unit || 'base'} = 1 ${variant.unit || variant.unitLabel || 'unit'}`,
                      ]
                        .filter(Boolean)
                        .join(' | ')
                    : [variant.sku, variant.unit].filter(Boolean).join(' | ') || 'No unit'}
                </div>
              </div>
              {variant.image ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    clearVariantImage(variant.imageKey)
                  }}
                  className="text-error shrink-0 px-1 text-[10px] font-medium"
                  title="Clear variant image"
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="min-w-0">
        <div className="border-border flex items-center justify-between border-b px-5 py-3">
          <div>
            <div className="text-foreground text-xs font-bold uppercase tracking-wider">
              Chi tiết phiên bản
            </div>
            <div className="text-foreground-muted mt-1 max-w-[42rem] truncate text-sm">
              {selectedVariant.displayName || selectedVariant.name}
            </div>
          </div>
          {selectedVariant.isConversion ? (
            <span className="bg-primary-500/10 text-primary-500 rounded-md px-2 py-1 text-[11px] font-semibold">
              Quy đổi
            </span>
          ) : null}
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="SKU">
            <input
              value={selectedVariant.sku}
              onChange={(event) => handleVariantSkuChange(selectedVariant.key, event.target.value)}
              className="form-input w-full text-sm uppercase"
            />
          </Field>
          <Field label="Mã vạch">
            <input
              value={selectedVariant.barcode}
              onChange={(event) => handleVariantBarcodeChange(selectedVariant.key, event.target.value)}
              className="form-input w-full text-sm"
            />
          </Field>
          <Field label="Đơn vị">
            <input
              value={selectedVariant.unit || selectedVariant.unitLabel || ''}
              onChange={(event) => handleVariantUnitChange(selectedVariant.key, event.target.value)}
              className="form-input w-full text-sm"
              placeholder="Đơn vị tính"
            />
          </Field>
          <Field label="Trọng lượng (g)">
            <input
              type="number"
              min="0"
              value={selectedVariant.weight || ''}
              onChange={(event) => handleVariantWeightChange(selectedVariant.key, Number(event.target.value) || 0)}
              className="form-input w-full text-sm"
            />
          </Field>
          <Field label="Tồn tối thiểu">
            <input
              type="number"
              min="0"
              step="0.01"
              value={selectedVariant.minStock ?? 0}
              onChange={(event) => handleVariantMinStockChange(selectedVariant.key, Number(event.target.value) || 0)}
              className="form-input w-full text-sm"
            />
          </Field>
          <Field label="Ca kiểm hàng">
            <select
              value={selectedVariant.lastCountShift || ''}
              onChange={(event) => handleVariantShiftChange(selectedVariant.key, event.target.value)}
              className="form-input w-full text-sm"
            >
              <option value="">Không đặt</option>
              {SHIFTS.map((shift) => (
                <option key={shift.value} value={shift.value}>
                  {shift.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Giá nhập">
            <PriceInput
              value={selectedVariant.costPrice || 0}
              onChange={(value: number) => handleVariantCostPriceChange(selectedVariant.key, value)}
              className="h-10 text-sm"
            />
          </Field>
          {priceBooks.map((priceBook: any) => (
            <Field key={priceBook.id} label={priceBook.name}>
              <PriceInput
                value={selectedVariant.priceBookPrices?.[priceBook.id] || 0}
                onChange={(value: number) =>
                  handleVariantPriceBookChange(selectedVariant.key, priceBook.id, value)
                }
                className="h-10 text-sm"
              />
            </Field>
          ))}
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-foreground-muted mb-1.5 block text-xs font-medium">{label}</label>
      {children}
    </div>
  )
}
