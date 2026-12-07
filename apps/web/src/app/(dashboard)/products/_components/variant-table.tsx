import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Package } from 'lucide-react';
import { uiInputClass, uiSelectClass } from '@/components/ui/form-layout';
import { PriceInput } from './product-form-modal';
import type React from 'react';
import type { ChangeEvent } from 'react';

export interface VariantTableProps {
  generatedVariants: any[];
  priceBooks: any[];
  formData: { unit: string };
  productImage: string | null | undefined;
  handleImageChange: (
    e: ChangeEvent<HTMLInputElement>,
    cb: (image: string) => void,
    displayName?: string,
  ) => void;
  setVariantImages: React.Dispatch<React.SetStateAction<Record<string, string | null>>>;
  clearVariantImage: (imageKey: string) => void;
  handleVariantSkuChange: (key: string, value: string) => void;
  handleVariantBarcodeChange: (key: string, value: string) => void;
  handleVariantUnitChange: (key: string, value: string) => void;
  handleVariantWeightChange: (key: string, value: number) => void;
  handleVariantMinStockChange: (key: string, value: number) => void;
  handleVariantShiftChange: (key: string, value: string) => void;
  handleVariantCostPriceChange: (key: string, value: number) => void;
  handleVariantPriceBookChange: (key: string, pbId: string, value: number) => void;
}

const SHIFTS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].flatMap((day) =>
  ['A', 'B', 'C', 'D'].map((shift) => ({
    value: `${day}_${shift}`,
    label: `${day} - Ca ${shift}`,
  })),
);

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
  const [selectedKey, setSelectedKey] = useState<string | null>(generatedVariants[0]?.key ?? null);
  const selectedVariant = useMemo(
    () => generatedVariants.find((variant) => variant.key === selectedKey) ?? generatedVariants[0],
    [generatedVariants, selectedKey],
  );

  useEffect(() => {
    if (!selectedVariant && generatedVariants[0]) setSelectedKey(generatedVariants[0].key);
  }, [generatedVariants, selectedVariant]);

  if (!selectedVariant) {
    return (
      <div className="border-border bg-background-secondary text-foreground-muted rounded-xl border p-8 text-center text-sm">
        Chưa có phiên bản nào được tạo
      </div>
    );
  }

  return (
    <div className="border-border bg-background-secondary grid min-h-[400px] min-w-0 grid-cols-1 overflow-hidden rounded-xl border shadow-sm lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
      <div className="border-border bg-background-tertiary/60 min-w-0 border-b lg:border-b-0 lg:border-r">
        <div className="border-border flex items-center justify-between border-b px-4 py-2.5">
          <div>
            <div className="text-foreground-secondary text-[11px] font-bold uppercase tracking-wider">
              Danh sách phiên bản
            </div>
            <div className="text-foreground-muted mt-0.5 text-xs tabular-nums">
              {generatedVariants.length} dòng
            </div>
          </div>
          <Package size={16} className="text-primary-500" />
        </div>
        <div className="max-h-[480px] overflow-y-auto p-2">
          {generatedVariants.map((variant) => (
            <div
              key={variant.key}
              onClick={() => setSelectedKey(variant.key)}
              className={`mb-1 flex w-full cursor-pointer items-center gap-2.5 rounded-lg border p-2 text-left transition-colors last:mb-0 ${
                selectedVariant.key === variant.key
                  ? 'border-primary-500/40 bg-primary-500/10'
                  : 'border-border bg-background-secondary hover:bg-background-tertiary'
              }`}
            >
              <label
                className="border-border bg-background-tertiary relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border"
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
                  <ImagePlus size={14} className="text-foreground-muted" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) =>
                    handleImageChange(
                      event,
                      (nextImage) =>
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
                <div className="text-foreground-base truncate text-[13px] font-semibold">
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
                    event.stopPropagation();
                    clearVariantImage(variant.imageKey);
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
        <div className="border-border bg-background-tertiary/40 flex items-center justify-between border-b px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-foreground-secondary text-[11px] font-bold uppercase tracking-wider">
              Chi tiết phiên bản
            </div>
            <div className="text-foreground-muted mt-0.5 max-w-[42rem] truncate text-[13px] font-medium">
              {selectedVariant.displayName || selectedVariant.name}
            </div>
          </div>
          {selectedVariant.isConversion ? (
            <span className="bg-primary-500/10 text-primary-600 dark:text-primary-400 shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold">
              Quy đổi
            </span>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-3.5 p-4 sm:grid-cols-2">
          <Field label="SKU">
            <input
              value={selectedVariant.sku}
              onChange={(event) => handleVariantSkuChange(selectedVariant.key, event.target.value)}
              className={`${uiInputClass} uppercase`}
            />
          </Field>
          <Field label="Mã vạch">
            <input
              value={selectedVariant.barcode}
              onChange={(event) =>
                handleVariantBarcodeChange(selectedVariant.key, event.target.value)
              }
              className={uiInputClass}
            />
          </Field>
          <Field label="Đơn vị">
            <input
              value={selectedVariant.unit || selectedVariant.unitLabel || ''}
              onChange={(event) => handleVariantUnitChange(selectedVariant.key, event.target.value)}
              className={uiInputClass}
              placeholder="Đơn vị tính"
            />
          </Field>
          <Field label="Trọng lượng (g)">
            <input
              type="number"
              min="0"
              value={selectedVariant.weight || ''}
              onChange={(event) =>
                handleVariantWeightChange(selectedVariant.key, Number(event.target.value) || 0)
              }
              className={`${uiInputClass} tabular-nums`}
            />
          </Field>
          <Field label="Tồn tối thiểu">
            <input
              type="number"
              min="0"
              step="0.01"
              value={selectedVariant.minStock ?? 0}
              onChange={(event) =>
                handleVariantMinStockChange(selectedVariant.key, Number(event.target.value) || 0)
              }
              className={`${uiInputClass} tabular-nums`}
            />
          </Field>
          <Field label="Ca kiểm hàng">
            <select
              value={selectedVariant.lastCountShift || ''}
              onChange={(event) =>
                handleVariantShiftChange(selectedVariant.key, event.target.value)
              }
              className={uiSelectClass}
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
              className="text-sm"
            />
          </Field>
          {priceBooks.map((priceBook: any) => (
            <Field key={priceBook.id} label={priceBook.name}>
              <PriceInput
                value={selectedVariant.priceBookPrices?.[priceBook.id] || 0}
                onChange={(value: number) =>
                  handleVariantPriceBookChange(selectedVariant.key, priceBook.id, value)
                }
                className="text-sm"
              />
            </Field>
          ))}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label className="text-foreground-secondary mb-1 block text-xs font-semibold">{label}</label>
      {children}
    </div>
  );
}
