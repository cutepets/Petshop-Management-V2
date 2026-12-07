'use client';
/* eslint-disable react/no-unescaped-entities */

import { ArrowLeft, Camera, Copy, Pencil, Plus, RefreshCw, Save, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { cn } from '@/lib/utils';
import { PriceInput } from '../shared/PriceInput';
import { SPECIES_OPTIONS } from '../shared/pricing-constants';
import { getGroomingColumnAvatarKey } from '../shared/spa-service-image.utils';
import { createDraftKey, getSpaRuleKey } from '../shared/pricing-helpers';
import type { BandDraft, FlatRateDraft, SpaDraft, SpaServiceColumn } from '../shared/pricing-types';

const OTHER_SERVICES_TAB = '__OTHER_SERVICES__';

// Map packageCode → icon (emoji) for service column headers
const SERVICE_ICON_MAP: Record<string, string> = {
  BATH: '🛁',
  BATH_CLEAN: '🧼',
  SHAVE: '✂️',
  BATH_SHAVE_CLEAN: '🪄',
  SPA: '💆',
};

function getServiceIcon(packageCode: string): string {
  const raw = packageCode?.trim() ?? '';
  const upper = raw.toUpperCase();
  // Direct code match first
  if (SERVICE_ICON_MAP[upper]) return SERVICE_ICON_MAP[upper];
  // Keyword match for Vietnamese display names
  if (/spa/i.test(raw)) return '💆';
  if (/cạo|shave/i.test(raw) && /tắm|bath/i.test(raw) && /vệ|clean/i.test(raw)) return '🪄'; // Tắm+Cạo+VS
  if (/cạo|shave/i.test(raw)) return '✂️';
  if (/vệ|clean/i.test(raw)) return '🧼';
  if (/tắm|bath/i.test(raw)) return '🛁';
  return '🐾';
}

function createEmptyFlatRateDraft(): FlatRateDraft {
  return {
    key: createDraftKey('flat'),
    sku: '',
    name: '',
    minWeight: '',
    maxWeight: '',
    price: '',
    durationMinutes: '',
  };
}

const PRICING_TABS: PageTabItem[] = [
  ...SPECIES_OPTIONS.map((option) => ({ id: option.value, label: option.label })),
  { id: OTHER_SERVICES_TAB, label: 'Khác' },
];

export function GroomingPricingMatrix({
  bands,
  serviceColumns,
  drafts,
  onBandChange,
  onBandRemove,
  onAddBand,
  onServiceChange,
  onServiceRemove,
  onAddService,
  onDraftChange,
  onSave,
  onFillEmptySkus,
  onServiceImageUpload,
  importExportControl,
  isSaving,
  canManagePricing,
  species,
  setSpecies,
  flatRateDrafts,
  onFlatRateChange,
  onFlatRateImageUpload,
}: {
  bands: BandDraft[];
  serviceColumns: SpaServiceColumn[];
  drafts: Record<string, SpaDraft>;
  onBandChange: (index: number, patch: Partial<BandDraft>) => void;
  onBandRemove: (index: number) => void;
  onAddBand: () => void;
  onServiceChange: (serviceKey: string, packageCode: string) => void;
  onServiceRemove: (serviceKey: string) => void;
  onAddService: () => void;
  onDraftChange: (bandKey: string, serviceKey: string, patch: Partial<SpaDraft>) => void;
  onSave: () => Promise<boolean | undefined> | boolean | undefined;
  onFillEmptySkus: () => void;
  onServiceImageUpload?: (column: SpaServiceColumn, file: File) => void;
  importExportControl?: ReactNode;
  isSaving: boolean;
  canManagePricing: boolean;
  species: string;
  setSpecies: (value: string) => void;
  flatRateDrafts: FlatRateDraft[];
  onFlatRateChange: (drafts: FlatRateDraft[]) => void;
  onFlatRateImageUpload?: (index: number, file: File) => void;
}) {
  const [isEditMode, setIsEditMode] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(species);
  const [columnAvatars, setColumnAvatars] = useState<Record<string, string>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const totalColumns = Math.max(1, serviceColumns.length + 1);
  const canEditPricing = canManagePricing && isEditMode;
  const isOtherServicesTab = activeTab === OTHER_SERVICES_TAB;

  const handleAvatarChange = (column: SpaServiceColumn, file: File) => {
    const avatarKey = getGroomingColumnAvatarKey(species, column.key);
    // Immediate local preview (dataURL)
    const reader = new FileReader();
    reader.onload = (e) => {
      setColumnAvatars((prev) => ({ ...prev, [avatarKey]: e.target?.result as string }));
    };
    reader.readAsDataURL(file);
    // Delegate upload + persist to parent (workspace has queryClient)
    onServiceImageUpload?.(column, file);
  };

  useEffect(() => {
    if (activeTab === OTHER_SERVICES_TAB) return;
    setActiveTab(species);
  }, [activeTab, species]);

  const handleExitEditMode = () => {
    setIsEditMode(false);
  };

  const addFlatRateRow = () => {
    onFlatRateChange([...flatRateDrafts, createEmptyFlatRateDraft()]);
  };

  return (
    <FormSection noPadding className="min-w-0 overflow-hidden">
      <div className="border-border bg-background-secondary flex flex-col gap-2.5 border-b px-3 py-2.5 sm:px-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('openGroomingSettings'))}
            className={`${uiButtonSecondaryClass} h-9 w-9 shrink-0 px-0`}
            title="Quay lại bảng điều phối"
          >
            <ArrowLeft size={16} />
          </button>

          <div className="border-border bg-background-base min-w-0 flex-1 overflow-hidden rounded-lg border">
            <PageTabs
              tabs={PRICING_TABS}
              activeTab={activeTab}
              onChange={(tabId) => {
                setActiveTab(tabId);
                if (tabId !== OTHER_SERVICES_TAB) {
                  setSpecies(tabId);
                }
              }}
              sticky={false}
              className="border-b-0 bg-transparent"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditPricing && !isOtherServicesTab ? (
            <>
              <button
                type="button"
                onClick={onAddBand}
                className={`${uiButtonSecondaryClass} border-primary-500/45 text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 border-dashed`}
              >
                <Plus size={14} />
                Hạng cân
              </button>
              <button
                type="button"
                onClick={onAddService}
                className={`${uiButtonSecondaryClass} border-primary-500/45 text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 border-dashed`}
              >
                <Plus size={14} />
                Dịch vụ
              </button>
            </>
          ) : null}

          {canEditPricing && isOtherServicesTab ? (
            <button
              type="button"
              onClick={addFlatRateRow}
              className={`${uiButtonSecondaryClass} border-primary-500/45 text-primary-600 hover:bg-primary-500/10 dark:text-primary-400 border-dashed`}
            >
              <Plus size={14} />
              Dịch vụ khác
            </button>
          ) : null}

          {canEditPricing ? (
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
                  {isSaving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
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

      <div className="flex min-w-0 flex-col gap-3 p-3 sm:p-4">
        {!isOtherServicesTab ? (
          <div className="border-border bg-background-base min-w-0 overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[1120px] border-separate border-spacing-0 text-left text-[13px]">
              <thead className="bg-background-tertiary sticky top-0 z-10">
                <tr>
                  <th className="border-border bg-background-tertiary text-foreground-secondary w-auto min-w-[270px] border-b border-r px-3 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                    Hạng cân
                  </th>
                  {serviceColumns.length === 0 ? (
                    <th className="border-border bg-background-tertiary text-foreground-secondary border-b px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider">
                      Dịch vụ
                    </th>
                  ) : (
                    serviceColumns.map((column) => {
                      const avatarKey = getGroomingColumnAvatarKey(species, column.key);
                      const avatarUrl = columnAvatars[avatarKey] ?? column.imageUrl;

                      return (
                        <th
                          key={column.key}
                          className="border-border bg-background-tertiary min-w-[230px] border-b border-r px-2.5 py-2 last:border-r-0"
                        >
                          <div className="flex items-center gap-2">
                            <div className="relative shrink-0">
                              <input
                                ref={(el) => {
                                  fileInputRefs.current[column.key] = el;
                                }}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleAvatarChange(column, file);
                                }}
                              />
                              <button
                                type="button"
                                disabled={!canEditPricing}
                                onClick={() =>
                                  canEditPricing && fileInputRefs.current[column.key]?.click()
                                }
                                title={canEditPricing ? 'Đổi ảnh dịch vụ' : undefined}
                                className={cn(
                                  'group relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg border transition-colors',
                                  avatarUrl
                                    ? 'border-border bg-transparent'
                                    : 'border-input-border bg-background-base border-dashed',
                                  canEditPricing &&
                                    'hover:border-primary-500/70 hover:bg-primary-500/10 cursor-pointer',
                                )}
                              >
                                {avatarUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={avatarUrl}
                                    alt={column.packageCode}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="text-foreground-muted/60 flex flex-col items-center gap-0.5">
                                    <Camera size={12} />
                                    <span className="text-[9px] font-medium leading-none">Ảnh</span>
                                  </div>
                                )}
                                {canEditPricing && (
                                  <div className="bg-background-base/75 absolute inset-0 flex items-center justify-center rounded-lg opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                                    <Camera size={13} className="text-primary-600" />
                                  </div>
                                )}
                              </button>
                            </div>

                            <div className="min-w-0 flex-1 text-left">
                              <div className="flex items-center gap-1">
                                {canEditPricing ? (
                                  <input
                                    value={column.packageCode}
                                    onChange={(event) =>
                                      onServiceChange(column.key, event.target.value)
                                    }
                                    placeholder="Tên dịch vụ"
                                    className={`${uiInputClass} h-7 min-w-[80px] px-2 text-xs font-bold`}
                                  />
                                ) : (
                                  <span className="text-foreground-base truncate text-xs font-bold leading-snug">
                                    {column.packageCode || 'Dịch vụ mới'}
                                  </span>
                                )}
                                {canEditPricing && (
                                  <button
                                    type="button"
                                    onClick={() => onServiceRemove(column.key)}
                                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-rose-500 transition-colors hover:bg-rose-500/10"
                                  >
                                    <X size={12} />
                                  </button>
                                )}
                              </div>
                              <p className="text-foreground-muted mt-0.5 text-[10px] font-semibold uppercase leading-none tracking-wider">
                                SKU · Giá · Thời gian
                              </p>
                            </div>
                          </div>
                        </th>
                      );
                    })
                  )}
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
                        <div className="flex items-center gap-1.5">
                          {canEditPricing ? (
                            <input
                              value={band.label}
                              onChange={(event) =>
                                onBandChange(index, { label: event.target.value })
                              }
                              placeholder="Tên hạng cân"
                              className={`${uiInputClass} h-8 w-[132px] px-2.5 text-[13px] font-semibold`}
                            />
                          ) : (
                            <p
                              className="text-foreground-base min-w-[132px] truncate text-[13px] font-semibold"
                              title={band.label || 'Hạng cân mới'}
                            >
                              {band.label || 'Hạng cân mới'}
                            </p>
                          )}

                          <div className="ml-1 flex shrink-0 items-center gap-1">
                            <span className="text-foreground-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                              từ
                            </span>
                            <input
                              value={band.minWeight}
                              onChange={(event) =>
                                onBandChange(index, { minWeight: event.target.value })
                              }
                              disabled={!canEditPricing}
                              inputMode="decimal"
                              className={`${uiInputClass} h-8 w-12 px-1 text-center text-[13px] font-semibold tabular-nums`}
                            />
                            <span className="text-foreground-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                              đến
                            </span>
                            <input
                              value={band.maxWeight}
                              onChange={(event) =>
                                onBandChange(index, { maxWeight: event.target.value })
                              }
                              disabled={!canEditPricing}
                              inputMode="decimal"
                              placeholder="∞"
                              className={`${uiInputClass} h-8 w-12 px-1 text-center text-[13px] font-semibold tabular-nums`}
                            />
                            <span className="text-foreground-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                              kg
                            </span>
                          </div>

                          {canEditPricing ? (
                            <button
                              type="button"
                              onClick={() => onBandRemove(index)}
                              title="Xóa hạng cân"
                              className="ml-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-rose-500 transition-colors hover:bg-rose-500/10"
                            >
                              <X size={13} />
                            </button>
                          ) : null}
                        </div>
                      </td>

                      {serviceColumns.length === 0 ? (
                        <td className="border-border text-foreground-muted border-b px-3 py-1.5 text-[13px]">
                          Chưa có dịch vụ nào cho ma trận này.
                        </td>
                      ) : (
                        serviceColumns.flatMap((column) => {
                          const draft = drafts[getSpaRuleKey(band.key, column.key)] ?? {
                            sku: '',
                            price: '',
                            durationMinutes: '',
                          };
                          return (
                            <td
                              key={`${band.key}:${column.key}`}
                              className="border-border border-b border-r px-2 py-1 align-middle last:border-r-0"
                            >
                              <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                                {canEditPricing ? (
                                  <input
                                    value={draft.sku}
                                    onChange={(event) =>
                                      onDraftChange(band.key, column.key, {
                                        sku: event.target.value,
                                      })
                                    }
                                    placeholder="-"
                                    className={`${uiInputClass} text-primary-600 dark:text-primary-400 h-8 w-[68px] shrink-0 px-1.5 text-center text-[11px] font-bold uppercase tabular-nums tracking-wider`}
                                  />
                                ) : (
                                  <span className="text-primary-600 dark:text-primary-400 w-[68px] shrink-0 text-center text-[11px] font-bold uppercase tabular-nums tracking-wider">
                                    {draft.sku || '-'}
                                  </span>
                                )}

                                <div className="w-[92px] shrink-0">
                                  <PriceInput
                                    value={draft.price}
                                    onChange={(value) =>
                                      onDraftChange(band.key, column.key, { price: value })
                                    }
                                    placeholder=""
                                    disabled={!canEditPricing}
                                  />
                                </div>

                                <div className="relative w-[56px] shrink-0">
                                  <input
                                    value={draft.durationMinutes}
                                    onChange={(event) =>
                                      onDraftChange(band.key, column.key, {
                                        durationMinutes: event.target.value,
                                      })
                                    }
                                    placeholder="-"
                                    inputMode="numeric"
                                    disabled={!canEditPricing}
                                    className={`${uiInputClass} h-8 w-full pl-1 pr-5 text-center text-xs font-semibold tabular-nums`}
                                  />
                                  <span className="text-foreground-muted pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px]">
                                    ph
                                  </span>
                                </div>
                              </div>
                            </td>
                          );
                        })
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {isOtherServicesTab ? (
          <div className="border-border bg-background-base min-w-0 overflow-hidden rounded-xl border">
            <div className="border-border bg-background-tertiary/60 flex items-center justify-between border-b px-3.5 py-2">
              <p className="text-foreground-secondary text-[11px] font-bold uppercase tracking-wider">
                Dịch vụ khác
              </p>
            </div>

            <div className="min-w-0 overflow-x-auto">
              <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left text-[13px]">
                <thead className="bg-background-tertiary sticky top-0 z-10">
                  <tr>
                    <th className="border-border text-foreground-secondary w-[110px] border-b px-2.5 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                      SKU
                    </th>
                    <th className="border-border text-foreground-secondary w-[56px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                      Ảnh
                    </th>
                    <th className="border-border text-foreground-secondary min-w-[180px] border-b px-2.5 py-2 text-left text-[11px] font-bold uppercase tracking-wider">
                      Tên dịch vụ
                    </th>
                    <th className="border-border text-foreground-secondary w-[84px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                      Từ kg
                    </th>
                    <th className="border-border text-foreground-secondary w-[84px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                      Đến kg
                    </th>
                    <th className="border-border text-foreground-secondary w-[130px] border-b px-2.5 py-2 text-right text-[11px] font-bold uppercase tracking-wider">
                      Giá
                    </th>
                    <th className="border-border text-foreground-secondary w-[84px] border-b px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider">
                      Phút
                    </th>
                    <th className="border-border w-[52px] border-b px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-border bg-background-secondary divide-y">
                  {flatRateDrafts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="text-foreground-muted px-4 py-8 text-center text-[13px]"
                      >
                        <div>Chưa có dịch vụ nào</div>
                        {canEditPricing ? (
                          <div className="mt-1 text-xs opacity-70">
                            Bấm "+ Dịch vụ khác" để tạo dịch vụ đầu tiên
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ) : (
                    flatRateDrafts.map((flatRate, index) => (
                      <tr
                        key={flatRate.key}
                        className="hover:bg-background-tertiary/40 h-9 transition-colors"
                      >
                        <td className="px-2 py-1 align-middle">
                          <input
                            value={flatRate.sku}
                            onChange={(event) =>
                              onFlatRateChange(
                                flatRateDrafts.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, sku: event.target.value } : item,
                                ),
                              )
                            }
                            placeholder="SKU"
                            disabled={!canEditPricing}
                            className={`${uiInputClass} text-primary-600 dark:text-primary-400 h-8 px-2 text-center text-[11px] font-bold uppercase tabular-nums tracking-wider`}
                          />
                        </td>

                        <td className="px-2 py-1 align-middle">
                          <div className="flex justify-center">
                            <input
                              ref={(el) => {
                                fileInputRefs.current[`flat-${flatRate.key}`] = el;
                              }}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                e.target.value = '';
                                onFlatRateImageUpload?.(index, file);
                              }}
                            />
                            <button
                              type="button"
                              disabled={!canEditPricing}
                              onClick={() =>
                                canEditPricing &&
                                fileInputRefs.current[`flat-${flatRate.key}`]?.click()
                              }
                              className="border-border bg-background-base text-foreground-muted flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border disabled:opacity-60"
                            >
                              {flatRate.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={flatRate.imageUrl}
                                  alt={flatRate.name || flatRate.sku || 'Dịch vụ'}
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
                            value={flatRate.name}
                            onChange={(event) =>
                              onFlatRateChange(
                                flatRateDrafts.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, name: event.target.value }
                                    : item,
                                ),
                              )
                            }
                            placeholder="Tên dịch vụ"
                            disabled={!canEditPricing}
                            className={`${uiInputClass} h-8 px-2.5 text-[13px] font-medium`}
                          />
                        </td>

                        <td className="px-2 py-1 align-middle">
                          <input
                            value={flatRate.minWeight}
                            onChange={(event) =>
                              onFlatRateChange(
                                flatRateDrafts.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, minWeight: event.target.value }
                                    : item,
                                ),
                              )
                            }
                            placeholder="0"
                            inputMode="decimal"
                            disabled={!canEditPricing}
                            className={`${uiInputClass} h-8 px-1.5 text-center text-[13px] font-semibold tabular-nums`}
                          />
                        </td>

                        <td className="px-2 py-1 align-middle">
                          <input
                            value={flatRate.maxWeight}
                            onChange={(event) =>
                              onFlatRateChange(
                                flatRateDrafts.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, maxWeight: event.target.value }
                                    : item,
                                ),
                              )
                            }
                            placeholder="∞"
                            inputMode="decimal"
                            disabled={!canEditPricing}
                            className={`${uiInputClass} h-8 px-1.5 text-center text-[13px] font-semibold tabular-nums`}
                          />
                        </td>

                        <td className="px-2 py-1 align-middle">
                          <PriceInput
                            value={flatRate.price}
                            onChange={(value) =>
                              onFlatRateChange(
                                flatRateDrafts.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, price: value } : item,
                                ),
                              )
                            }
                            placeholder=""
                            disabled={!canEditPricing}
                          />
                        </td>

                        <td className="px-2 py-1 align-middle">
                          <div className="relative">
                            <input
                              value={flatRate.durationMinutes}
                              onChange={(event) =>
                                onFlatRateChange(
                                  flatRateDrafts.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? { ...item, durationMinutes: event.target.value }
                                      : item,
                                  ),
                                )
                              }
                              placeholder="-"
                              inputMode="numeric"
                              disabled={!canEditPricing}
                              className={`${uiInputClass} h-8 pl-1.5 pr-5 text-center text-[13px] font-semibold tabular-nums`}
                            />
                            <span className="text-foreground-muted pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px]">
                              ph
                            </span>
                          </div>
                        </td>

                        <td className="px-2 py-1 text-center align-middle">
                          {canEditPricing ? (
                            <button
                              type="button"
                              onClick={() =>
                                onFlatRateChange(
                                  flatRateDrafts.filter((_, itemIndex) => itemIndex !== index),
                                )
                              }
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
        ) : null}
      </div>
    </FormSection>
  );
}
