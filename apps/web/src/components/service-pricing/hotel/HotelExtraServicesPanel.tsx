'use client';

import { Camera, Plus, X } from 'lucide-react';
import { useRef } from 'react';
import { FormSection, uiButtonSecondaryClass, uiInputClass } from '@/components/ui/form-layout';
import { PriceInput } from '../shared/PriceInput';
import { createHotelExtraServiceDraft } from '../shared/pricing-helpers';
import type { HotelExtraServiceDraft } from '../shared/pricing-types';

export function HotelExtraServicesPanel({
  drafts,
  onChange,
  onImageUpload,
  canEditPricing,
}: {
  drafts: HotelExtraServiceDraft[];
  onChange: (drafts: HotelExtraServiceDraft[]) => void;
  onImageUpload?: (index: number, file: File) => void;
  canEditPricing: boolean;
}) {
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  return (
    <FormSection
      title="Dịch vụ khác"
      className="min-w-0"
      actions={
        canEditPricing ? (
          <button
            type="button"
            onClick={() => onChange([...drafts, createHotelExtraServiceDraft()])}
            className={`${uiButtonSecondaryClass} border-primary-500/45 text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 h-8 border-dashed px-3 text-xs`}
          >
            <Plus size={13} />
            Thêm
          </button>
        ) : null
      }
    >
      <div className="border-border bg-background-base min-w-0 overflow-hidden rounded-xl border">
        <div className="custom-scrollbar min-w-0 overflow-x-auto">
          <table className="w-full min-w-[740px] border-separate border-spacing-0 text-left text-[13px]">
            <thead className="bg-background-tertiary sticky top-0 z-10">
              <tr>
                <th className="border-border text-foreground-secondary w-[96px] border-b px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider">
                  SKU
                </th>
                <th className="border-border text-foreground-secondary w-[48px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                  Ảnh
                </th>
                <th className="border-border text-foreground-secondary min-w-[160px] border-b px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider">
                  Tên dịch vụ
                </th>
                <th className="border-border text-foreground-secondary w-[68px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                  Từ KG
                </th>
                <th className="border-border text-foreground-secondary w-[68px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                  Đến KG
                </th>
                <th className="border-border text-foreground-secondary w-[120px] border-b px-2.5 py-2 text-right text-[11px] font-bold uppercase tracking-wider">
                  Giá
                </th>
                <th className="border-border w-[40px] border-b px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-border bg-background-secondary divide-y">
              {drafts.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="text-foreground-muted px-4 py-6 text-center text-[13px]"
                  >
                    Chưa có dịch vụ khác cho Hotel.
                  </td>
                </tr>
              ) : (
                drafts.map((draft, index) => (
                  <tr
                    key={draft.key}
                    className="hover:bg-background-tertiary/40 h-9 transition-colors"
                  >
                    <td className="px-2 py-1 align-middle">
                      <input
                        value={draft.sku}
                        onChange={(event) =>
                          onChange(
                            drafts.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, sku: event.target.value } : item,
                            ),
                          )
                        }
                        disabled={!canEditPricing}
                        placeholder="-"
                        className={`${uiInputClass} text-primary-600 dark:text-primary-400 h-8 px-2 text-center text-[11px] font-bold uppercase tabular-nums tracking-wider`}
                      />
                    </td>
                    <td className="px-2 py-1 align-middle">
                      <div className="flex justify-center">
                        <input
                          ref={(el) => {
                            fileInputRefs.current[draft.key] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;
                            event.target.value = '';
                            onImageUpload?.(index, file);
                          }}
                        />
                        <button
                          type="button"
                          disabled={!canEditPricing}
                          onClick={() =>
                            canEditPricing && fileInputRefs.current[draft.key]?.click()
                          }
                          className="border-border bg-background-base text-foreground-muted flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border disabled:opacity-60"
                        >
                          {draft.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={draft.imageUrl}
                              alt={draft.name || draft.sku || 'Dịch vụ'}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Camera size={13} />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-2 py-1 align-middle">
                      <input
                        value={draft.name}
                        onChange={(event) =>
                          onChange(
                            drafts.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, name: event.target.value } : item,
                            ),
                          )
                        }
                        disabled={!canEditPricing}
                        placeholder="Tên dịch vụ"
                        className={`${uiInputClass} h-8 px-2.5 text-[13px] font-medium`}
                      />
                    </td>
                    <td className="px-2 py-1 align-middle">
                      <input
                        value={draft.minWeight}
                        onChange={(event) =>
                          onChange(
                            drafts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, minWeight: event.target.value }
                                : item,
                            ),
                          )
                        }
                        disabled={!canEditPricing}
                        inputMode="decimal"
                        placeholder="0"
                        className={`${uiInputClass} h-8 px-1.5 text-center text-[13px] font-semibold tabular-nums`}
                      />
                    </td>
                    <td className="px-2 py-1 align-middle">
                      <input
                        value={draft.maxWeight}
                        onChange={(event) =>
                          onChange(
                            drafts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, maxWeight: event.target.value }
                                : item,
                            ),
                          )
                        }
                        disabled={!canEditPricing}
                        inputMode="decimal"
                        placeholder="∞"
                        className={`${uiInputClass} h-8 px-1.5 text-center text-[13px] font-semibold tabular-nums`}
                      />
                    </td>
                    <td className="px-2 py-1 align-middle">
                      <PriceInput
                        value={draft.price}
                        onChange={(value) =>
                          onChange(
                            drafts.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, price: value } : item,
                            ),
                          )
                        }
                        disabled={!canEditPricing}
                      />
                    </td>
                    <td className="px-2 py-1 text-center align-middle">
                      {canEditPricing ? (
                        <button
                          type="button"
                          onClick={() =>
                            onChange(drafts.filter((_, itemIndex) => itemIndex !== index))
                          }
                          title="Xóa dịch vụ"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-rose-500 transition-colors hover:bg-rose-500/10"
                        >
                          <X size={13} />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </FormSection>
  );
}
