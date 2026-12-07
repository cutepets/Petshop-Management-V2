'use client';
/* eslint-disable react/no-unescaped-entities */

import { ArrowLeft, Camera, Copy, Pencil, Plus, RefreshCw, Save, X } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import {
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import type { HolidayCalendarDate, PricingDayType } from '@/lib/api/pricing.api';
import { cn } from '@/lib/utils';
import { PriceInput } from '../shared/PriceInput';
import { DAY_TYPE_OPTIONS, HOTEL_SPECIES_COLUMNS } from '../shared/pricing-constants';
import { getHotelRuleKey } from '../shared/pricing-helpers';
import type {
  BandDraft,
  HolidayDraft,
  HotelDraft,
  HotelExtraServiceDraft,
} from '../shared/pricing-types';
import { HolidayCalendarPanel } from './HolidayCalendarPanel';
import { HotelExtraServicesPanel } from './HotelExtraServicesPanel';

export function UnifiedHotelPricingPanel({
  bands,
  drafts,
  onBandChange,
  onBandRemove,
  onAddBand,
  onDraftChange,
  onSave,
  onFillEmptySkus,
  importExportControl,
  isSaving,
  holidays,
  hotelServiceImages,
  onHotelServiceImageUpload,
  hotelExtraServiceDrafts,
  onHotelExtraServiceDraftsChange,
  onHotelExtraServiceImageUpload,
  newHoliday,
  editingHolidayId,
  onHolidayDraftChange,
  onSubmitHoliday,
  onCancelHolidayEdit,
  onEditHoliday,
  onDeleteHoliday,
  isSavingHoliday,
  canManagePricing,
  permissionHint,
}: {
  bands: BandDraft[];
  drafts: Record<string, HotelDraft>;
  onBandChange: (index: number, patch: Partial<BandDraft>) => void;
  onBandRemove: (index: number) => void;
  onAddBand: () => void;
  onDraftChange: (
    bandId: string,
    dayType: PricingDayType,
    species: string,
    patch: Partial<HotelDraft>,
  ) => void;
  onSave: () => Promise<boolean | undefined> | boolean | undefined;
  onFillEmptySkus: () => void;
  importExportControl?: ReactNode;
  isSaving: boolean;
  holidays: HolidayCalendarDate[];
  hotelServiceImages: Map<string, string>;
  onHotelServiceImageUpload?: (species: string, file: File) => void;
  hotelExtraServiceDrafts: HotelExtraServiceDraft[];
  onHotelExtraServiceDraftsChange: (drafts: HotelExtraServiceDraft[]) => void;
  onHotelExtraServiceImageUpload?: (index: number, file: File) => void;
  newHoliday: HolidayDraft;
  editingHolidayId: string | null;
  onHolidayDraftChange: (patch: Partial<HolidayDraft>) => void;
  onSubmitHoliday: () => void;
  onCancelHolidayEdit: () => void;
  onEditHoliday: (holiday: HolidayCalendarDate) => void;
  onDeleteHoliday: (id: string) => void;
  isSavingHoliday: boolean;
  canManagePricing: boolean;
  permissionHint: string;
}) {
  const [isEditMode, setIsEditMode] = useState(false);
  const hotelImageInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const totalColumns = 1 + HOTEL_SPECIES_COLUMNS.length * (DAY_TYPE_OPTIONS.length + 1);
  const canEditHotelPricing = canManagePricing && isEditMode;

  const handleExitEditMode = () => {
    onCancelHolidayEdit();
    setIsEditMode(false);
  };

  return (
    <div className="grid min-h-0 min-w-0 gap-3.5 2xl:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
      <FormSection noPadding className="min-h-0 min-w-0 overflow-hidden">
        <div className="border-border bg-background-secondary flex flex-col gap-2.5 border-b px-3 py-2.5 sm:px-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('closeHotelSettings'))}
              className={`${uiButtonSecondaryClass} h-9 w-9 shrink-0 px-0`}
              title="Quay lại sơ đồ"
            >
              <ArrowLeft size={16} />
            </button>
            <h3 className="text-foreground-base truncate text-[15px] font-bold">Bảng giá Hotel</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditHotelPricing ? (
              <button
                type="button"
                onClick={onAddBand}
                className={`${uiButtonSecondaryClass} border-primary-500/45 text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 border-dashed`}
              >
                <Plus size={14} />
                Hạng cân
              </button>
            ) : null}

            {canEditHotelPricing ? (
              <button
                type="button"
                onClick={onFillEmptySkus}
                className={`${uiButtonSecondaryClass} border-dashed border-sky-500/45 text-sky-600 hover:bg-sky-500/10 dark:text-sky-400`}
              >
                <Copy size={14} />
                Set SKU auto
              </button>
            ) : null}

            {canManagePricing ? (
              <>
                {importExportControl}
                {isEditMode ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const success = await onSave();
                      if (success) handleExitEditMode();
                    }}
                    disabled={isSaving}
                    className={uiButtonPrimaryClass}
                  >
                    {isSaving ? (
                      <RefreshCw size={15} className="animate-spin" />
                    ) : (
                      <Save size={15} />
                    )}
                    Lưu bảng giá
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsEditMode(true)}
                    className={uiButtonPrimaryClass}
                  >
                    <Pencil size={15} />
                    Sửa bảng giá
                  </button>
                )}
              </>
            ) : null}
          </div>
        </div>

        <div className="min-w-0 p-3 sm:p-4">
          {!canManagePricing ? (
            <p className="mb-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
              {permissionHint}
            </p>
          ) : null}

          <div className="custom-scrollbar border-border bg-background-base min-w-0 overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left text-[13px]">
              <thead className="bg-background-tertiary sticky top-0 z-10">
                <tr>
                  <th
                    rowSpan={2}
                    className="border-border bg-background-tertiary text-foreground-secondary w-[290px] border-b border-r px-3 py-2 text-center text-[11px] font-bold uppercase tracking-wider"
                  >
                    Hạng cân
                  </th>
                  {HOTEL_SPECIES_COLUMNS.map((speciesOption, idx) => (
                    <th
                      key={speciesOption.value}
                      colSpan={DAY_TYPE_OPTIONS.length + 1}
                      className={cn(
                        'border-border bg-background-tertiary text-foreground-secondary border-b px-3 py-2 text-center text-[11px] font-bold uppercase tracking-wider',
                        idx > 0 ? 'border-l' : '',
                      )}
                    >
                      <div className="flex items-center justify-center gap-2.5">
                        <input
                          ref={(el) => {
                            hotelImageInputRefs.current[speciesOption.value] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;
                            event.target.value = '';
                            onHotelServiceImageUpload?.(speciesOption.value, file);
                          }}
                        />
                        <button
                          type="button"
                          disabled={!canEditHotelPricing}
                          onClick={() =>
                            canEditHotelPricing &&
                            hotelImageInputRefs.current[speciesOption.value]?.click()
                          }
                          title={canEditHotelPricing ? 'Đổi ảnh Hotel' : undefined}
                          className="border-border bg-background-base text-foreground-muted flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border disabled:opacity-60"
                        >
                          {hotelServiceImages.get(speciesOption.value) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={hotelServiceImages.get(speciesOption.value)}
                              alt={`Hotel ${speciesOption.label}`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Camera size={13} />
                          )}
                        </button>
                        <span>{speciesOption.label}</span>
                      </div>
                    </th>
                  ))}
                </tr>
                <tr>
                  {HOTEL_SPECIES_COLUMNS.flatMap((speciesOption, speciesIdx) => [
                    <th
                      key={`${speciesOption.value}:sku`}
                      className={cn(
                        'border-border bg-background-tertiary text-foreground-secondary w-[76px] border-b px-2.5 py-1.5 text-center text-[11px] font-bold uppercase tracking-wider',
                        speciesIdx > 0 ? 'border-l' : '',
                      )}
                    >
                      SKU
                    </th>,
                    ...DAY_TYPE_OPTIONS.map((option) => (
                      <th
                        key={`${speciesOption.value}:${option.value}`}
                        className="border-border bg-background-tertiary text-foreground-secondary w-[110px] border-b px-2.5 py-1.5 text-right text-[11px] font-bold uppercase tracking-wider"
                      >
                        {option.label}
                      </th>
                    )),
                  ])}
                </tr>
              </thead>
              <tbody className="divide-border bg-background-secondary divide-y">
                {bands.length === 0 ? (
                  <tr>
                    <td
                      colSpan={totalColumns}
                      className="text-foreground-muted px-4 py-10 text-center text-[13px]"
                    >
                      Chưa có hạng cân. Bấm "+ Hạng cân" để bắt đầu.
                    </td>
                  </tr>
                ) : (
                  bands.map((band, index) => (
                    <tr
                      key={band.key}
                      className="hover:bg-background-tertiary/40 h-9 transition-colors"
                    >
                      <td className="border-border bg-background-base/60 border-b border-r px-2.5 py-1 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            {canEditHotelPricing ? (
                              <input
                                value={band.label}
                                onChange={(event) =>
                                  onBandChange(index, { label: event.target.value })
                                }
                                placeholder="Tên hạng cân"
                                className={`${uiInputClass} h-8 px-2.5 text-[13px] font-semibold`}
                              />
                            ) : (
                              <p className="text-foreground-base truncate text-[13px] font-semibold">
                                {band.label || 'Hạng cân mới'}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <div className="flex items-center gap-1">
                              <span className="text-foreground-muted text-[10px] font-semibold uppercase tracking-wider">
                                Từ
                              </span>
                              <input
                                value={band.minWeight}
                                onChange={(event) =>
                                  onBandChange(index, { minWeight: event.target.value })
                                }
                                disabled={!canEditHotelPricing}
                                inputMode="decimal"
                                className={`${uiInputClass} h-8 w-12 px-1 text-center text-[13px] font-semibold tabular-nums`}
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="text-foreground-muted text-[10px] font-semibold uppercase tracking-wider">
                                Đến
                              </span>
                              <input
                                value={band.maxWeight}
                                onChange={(event) =>
                                  onBandChange(index, { maxWeight: event.target.value })
                                }
                                disabled={!canEditHotelPricing}
                                inputMode="decimal"
                                placeholder="∞"
                                className={`${uiInputClass} h-8 w-12 px-1 text-center text-[13px] font-semibold tabular-nums`}
                              />
                            </div>
                          </div>

                          {canEditHotelPricing ? (
                            <button
                              type="button"
                              onClick={() => onBandRemove(index)}
                              title="Xóa hạng cân"
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-rose-500 transition-colors hover:bg-rose-500/10"
                            >
                              <X size={13} />
                            </button>
                          ) : null}
                        </div>
                      </td>

                      {HOTEL_SPECIES_COLUMNS.flatMap((speciesOption, speciesIdx) => {
                        const regularKey = getHotelRuleKey(
                          band.key,
                          'REGULAR',
                          speciesOption.value,
                        );
                        const holidayKey = getHotelRuleKey(
                          band.key,
                          'HOLIDAY',
                          speciesOption.value,
                        );
                        const skuDraft = drafts[regularKey] ?? drafts[holidayKey];
                        const skuValue = skuDraft?.sku ?? '';
                        return [
                          <td
                            key={`${band.key}:${speciesOption.value}:sku`}
                            className={cn(
                              'border-border border-b px-2 py-1 text-center align-middle',
                              speciesIdx > 0 ? 'border-l' : '',
                            )}
                          >
                            {canEditHotelPricing ? (
                              <input
                                value={skuValue}
                                onChange={(event) =>
                                  onDraftChange(band.key, 'REGULAR', speciesOption.value, {
                                    sku: event.target.value,
                                  })
                                }
                                placeholder="-"
                                className={`${uiInputClass} text-primary-600 dark:text-primary-400 h-8 max-w-[80px] px-1.5 text-center text-[11px] font-bold uppercase tabular-nums tracking-wider`}
                              />
                            ) : (
                              <span className="text-primary-600 dark:text-primary-400 whitespace-nowrap text-[11px] font-bold uppercase tabular-nums tracking-wider">
                                {skuValue || '-'}
                              </span>
                            )}
                          </td>,
                          ...DAY_TYPE_OPTIONS.map((option) => {
                            const draft = drafts[
                              getHotelRuleKey(band.key, option.value, speciesOption.value)
                            ] ?? { sku: '', fullDayPrice: '' };
                            return (
                              <td
                                key={`${band.key}:${speciesOption.value}:${option.value}`}
                                className="border-border border-b px-2 py-1 align-middle"
                              >
                                <PriceInput
                                  value={draft.fullDayPrice}
                                  onChange={(value) =>
                                    onDraftChange(band.key, option.value, speciesOption.value, {
                                      fullDayPrice: value,
                                    })
                                  }
                                  placeholder=""
                                  disabled={!canEditHotelPricing}
                                />
                              </td>
                            );
                          }),
                        ];
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </FormSection>

      <div className="flex min-h-0 min-w-0 flex-col gap-3.5">
        <HolidayCalendarPanel
          holidays={holidays}
          newHoliday={newHoliday}
          editingHolidayId={editingHolidayId}
          onHolidayDraftChange={onHolidayDraftChange}
          onSubmitHoliday={onSubmitHoliday}
          onCancelEdit={onCancelHolidayEdit}
          onEditHoliday={onEditHoliday}
          onDeleteHoliday={onDeleteHoliday}
          isSavingHoliday={isSavingHoliday}
          canManagePricing={canManagePricing}
          canEditPricing={canEditHotelPricing}
        />

        <HotelExtraServicesPanel
          drafts={hotelExtraServiceDrafts}
          onChange={onHotelExtraServiceDraftsChange}
          onImageUpload={onHotelExtraServiceImageUpload}
          canEditPricing={canEditHotelPricing}
        />
      </div>
    </div>
  );
}
