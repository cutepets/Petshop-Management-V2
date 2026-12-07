'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Loader2,
  Pencil,
  Save,
  Settings as SettingsIcon,
  Star,
  Tag,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { api } from '@/lib/api';
import { PRICE_BOOK_QUERY_KEY, extractPriceBooks, type PriceBookOption } from '@/lib/price-books';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { AppDialog } from '@/components/ui/app-dialog';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { DenseDataTable, EmptyState, type DenseColumnDef } from '@/components/ui/dense-data-table';
import { cn } from '@/lib/utils';

type LoyaltyTierRule = {
  tier: 'BRONZE' | 'SILVER' | 'GOLD' | 'DIAMOND';
  minSpent: number;
  discount: number;
  benefit: string;
};

type LoyaltyConfigState = {
  loyaltySpendPerPoint: number;
  loyaltyPointValue: number;
  loyaltyPointExpiryMonths: number;
  loyaltyTierRetentionMonths: number;
  loyaltyTierRules: LoyaltyTierRule[];
  loyaltyExcludeDiscountedItems: boolean;
};

type CustomerGroup = {
  id: string;
  name: string;
  color: string;
  pricePolicy: string;
  priceBookId?: string | null;
  priceBook?: { id: string; name: string } | null;
  discount: number;
  description?: string | null;
  isDefault: boolean;
  isActive: boolean;
};

const DEFAULT_LOYALTY_CONFIG: LoyaltyConfigState = {
  loyaltySpendPerPoint: 10000,
  loyaltyPointValue: 100,
  loyaltyPointExpiryMonths: 12,
  loyaltyTierRetentionMonths: 6,
  loyaltyExcludeDiscountedItems: false,
  loyaltyTierRules: [
    { tier: 'BRONZE', minSpent: 0, discount: 0, benefit: 'Giá bán lẻ thông thường' },
    {
      tier: 'SILVER',
      minSpent: 2000000,
      discount: 3,
      benefit: 'Giảm 3% mỗi đơn, ưu tiên đặt lịch',
    },
    {
      tier: 'GOLD',
      minSpent: 10000000,
      discount: 5,
      benefit: 'Giảm 5% mỗi đơn, quà sinh nhật pet',
    },
    {
      tier: 'DIAMOND',
      minSpent: 30000000,
      discount: 8,
      benefit: 'Giảm 8%, dịch vụ miễn phí 1 lần/tháng',
    },
  ],
};

const GROUP_COLOR_OPTIONS = ['#6366f1', '#f59e0b', '#8b5cf6', '#10b981', '#06b6d4', '#ec4899'];

const TIER_BADGE_LABEL: Record<LoyaltyTierRule['tier'], string> = {
  BRONZE: 'Đồng',
  SILVER: 'Bạc',
  GOLD: 'Vàng',
  DIAMOND: 'Bạch Kim',
};

const TIER_BADGE_CLASS: Record<LoyaltyTierRule['tier'], string> = {
  BRONZE: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  SILVER: 'border-slate-400/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  GOLD: 'border-yellow-500/35 bg-yellow-500/12 text-yellow-700 dark:text-yellow-300',
  DIAMOND: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
};

const SETTINGS_TABS: PageTabItem[] = [
  { id: 'groups', label: 'Nhóm khách hàng', icon: Tag },
  { id: 'loyalty', label: 'Tích điểm & Hạng thẻ', icon: Trophy },
];

const TIER_COLUMNS: DenseColumnDef[] = [
  { id: 'tier', label: 'Hạng', width: 'w-[116px]' },
  { id: 'minSpent', label: 'Ngưỡng chi tiêu (VND)', width: 'w-[180px]', align: 'right' },
  { id: 'discount', label: 'Chiết khấu (%)', width: 'w-[120px]', align: 'right' },
  { id: 'benefit', label: 'Ưu đãi', minWidth: 'min-w-[200px]' },
];

function TierChip({ tier }: { tier: LoyaltyTierRule['tier'] }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-md border px-2 py-0.5 text-[11.5px] font-semibold',
        TIER_BADGE_CLASS[tier],
      )}
    >
      {TIER_BADGE_LABEL[tier]}
    </span>
  );
}

function toNonNegativeInteger(value: unknown) {
  const normalized = Number(value);
  return Number.isFinite(normalized) ? Math.max(0, Math.floor(normalized)) : 0;
}

function parseMoneyInput(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function formatMoneyInput(value: number) {
  return toNonNegativeInteger(value).toLocaleString('vi-VN');
}

function sanitizeLoyaltyConfig(config: LoyaltyConfigState): LoyaltyConfigState {
  return {
    ...config,
    loyaltySpendPerPoint: toNonNegativeInteger(config.loyaltySpendPerPoint),
    loyaltyPointValue: toNonNegativeInteger(config.loyaltyPointValue),
    loyaltyPointExpiryMonths: toNonNegativeInteger(config.loyaltyPointExpiryMonths),
    loyaltyTierRetentionMonths: toNonNegativeInteger(config.loyaltyTierRetentionMonths),
    loyaltyExcludeDiscountedItems: Boolean(config.loyaltyExcludeDiscountedItems),
    loyaltyTierRules: config.loyaltyTierRules.map((rule) => ({
      ...rule,
      minSpent: toNonNegativeInteger(rule.minSpent),
      discount: toNonNegativeInteger(rule.discount),
    })),
  };
}

function parseLoyaltyConfig(configs: Record<string, any> | undefined): LoyaltyConfigState {
  if (!configs) return DEFAULT_LOYALTY_CONFIG;

  let parsedRules = DEFAULT_LOYALTY_CONFIG.loyaltyTierRules;
  try {
    if (configs.loyaltyTierRules) {
      const json = JSON.parse(configs.loyaltyTierRules);
      if (Array.isArray(json) && json.length > 0) parsedRules = json;
    }
  } catch {
    // ignore parsing errors
  }

  return {
    loyaltySpendPerPoint: toNonNegativeInteger(
      configs.loyaltySpendPerPoint ?? DEFAULT_LOYALTY_CONFIG.loyaltySpendPerPoint,
    ),
    loyaltyPointValue: toNonNegativeInteger(
      configs.loyaltyPointValue ?? DEFAULT_LOYALTY_CONFIG.loyaltyPointValue,
    ),
    loyaltyPointExpiryMonths: toNonNegativeInteger(
      configs.loyaltyPointExpiryMonths ?? DEFAULT_LOYALTY_CONFIG.loyaltyPointExpiryMonths,
    ),
    loyaltyTierRetentionMonths: toNonNegativeInteger(
      configs.loyaltyTierRetentionMonths ?? DEFAULT_LOYALTY_CONFIG.loyaltyTierRetentionMonths,
    ),
    loyaltyExcludeDiscountedItems: Boolean(
      configs.loyaltyExcludeDiscountedItems ?? DEFAULT_LOYALTY_CONFIG.loyaltyExcludeDiscountedItems,
    ),
    loyaltyTierRules: parsedRules,
  };
}

interface CustomerSettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CustomerSettingsDrawer({ isOpen, onClose }: CustomerSettingsDrawerProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('groups');
  const [form, setForm] = useState<LoyaltyConfigState>(DEFAULT_LOYALTY_CONFIG);
  const emptyGroupForm = {
    id: '',
    name: '',
    color: GROUP_COLOR_OPTIONS[0],
    priceBookId: '' as string,
    discount: 0,
    description: '',
    isDefault: false,
  };
  const [groupForm, setGroupForm] = useState(emptyGroupForm);
  const [editGroupMode, setEditGroupMode] = useState(false);
  const [editLoyaltyMode, setEditLoyaltyMode] = useState(false);

  const { data: configs, isLoading: isLoadingConfigs } = useQuery({
    queryKey: ['settings', 'configs', 'loyalty'],
    queryFn: async () => {
      const res = await api.get('/settings/configs');
      return (res.data.data ?? {}) as Record<string, any>;
    },
    enabled: isOpen,
  });

  const { data: customerGroups = [], isLoading: isLoadingGroups } = useQuery({
    queryKey: ['settings', 'customer-groups'],
    queryFn: async () => {
      const res = await api.get('/customer-groups');
      return (res.data.data ?? []) as CustomerGroup[];
    },
    enabled: isOpen,
  });

  const { data: priceBooks = [] } = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: async () => {
      const res = await api.get('/inventory/price-books');
      return extractPriceBooks(res) as PriceBookOption[];
    },
    enabled: isOpen,
  });

  useEffect(() => {
    if (configs) {
      setForm(sanitizeLoyaltyConfig(parseLoyaltyConfig(configs)));
    }
  }, [configs]);

  const saveConfigMutation = useMutation({
    mutationFn: async (payload: LoyaltyConfigState) => {
      const res = await api.put('/settings/configs', {
        loyaltySpendPerPoint: payload.loyaltySpendPerPoint,
        loyaltyPointValue: payload.loyaltyPointValue,
        loyaltyPointExpiryMonths: payload.loyaltyPointExpiryMonths,
        loyaltyTierRetentionMonths: payload.loyaltyTierRetentionMonths,
        loyaltyExcludeDiscountedItems: payload.loyaltyExcludeDiscountedItems,
        loyaltyTierRules: JSON.stringify(payload.loyaltyTierRules),
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã lưu cấu hình tích điểm');
      queryClient.invalidateQueries({ queryKey: ['settings', 'configs', 'loyalty'] });
      setEditLoyaltyMode(false);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể lưu cấu hình tích điểm');
    },
  });

  const groupMutation = useMutation({
    mutationFn: async (payload: typeof groupForm) => {
      const selectedBook = priceBooks.find((pb) => pb.id === payload.priceBookId);
      const pricePolicy = selectedBook ? selectedBook.name : 'Giá lẻ';
      const body = {
        name: payload.name,
        color: payload.color,
        pricePolicy,
        priceBookId: payload.priceBookId || null,
        discount: payload.discount,
        description: payload.description,
        isDefault: payload.isDefault,
      };
      if (payload.id) {
        const res = await api.put(`/customer-groups/${payload.id}`, body);
        return res.data;
      }
      const res = await api.post('/customer-groups', body);
      return res.data;
    },
    onSuccess: () => {
      toast.success(groupForm.id ? 'Cập nhật nhóm thành công' : 'Đã thêm nhóm khách hàng');
      queryClient.invalidateQueries({ queryKey: ['settings', 'customer-groups'] });
      setGroupForm(emptyGroupForm);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể lưu nhóm khách hàng');
    },
  });

  const deleteGroupMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/customer-groups/${id}`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã xóa nhóm khách hàng');
      queryClient.invalidateQueries({ queryKey: ['settings', 'customer-groups'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xóa nhóm khách hàng');
    },
  });

  const setDefaultGroupMutation = useMutation({
    mutationFn: async (targetId: string) => {
      await Promise.all(
        customerGroups.map((group) =>
          api.put(`/customer-groups/${group.id}`, {
            ...group,
            priceBookId: group.priceBookId ?? null,
            isDefault: group.id === targetId,
          }),
        ),
      );
    },
    onSuccess: () => {
      toast.success('Đã cập nhật nhóm mặc định');
      queryClient.invalidateQueries({ queryKey: ['settings', 'customer-groups'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật nhóm mặc định');
    },
  });

  const hasUnsavedConfig = useMemo(() => {
    const original = sanitizeLoyaltyConfig(parseLoyaltyConfig(configs));
    return JSON.stringify(original) !== JSON.stringify(sanitizeLoyaltyConfig(form));
  }, [configs, form]);

  const groupColumns = useMemo<DenseColumnDef[]>(() => {
    const cols: DenseColumnDef[] = [
      { id: 'name', label: 'Nhóm', minWidth: 'min-w-[160px]' },
      { id: 'policy', label: 'Chính sách giá', minWidth: 'min-w-[140px]' },
      { id: 'discount', label: 'Chiết khấu', width: 'w-[104px]', align: 'right' },
      { id: 'default', label: 'Mặc định', width: 'w-[86px]', align: 'center' },
    ];
    if (editGroupMode) {
      cols.push({ id: 'actions', label: 'Thao tác', width: 'w-[96px]', align: 'right' });
    }
    return cols;
  }, [editGroupMode]);

  const handleTierRuleChange = (
    tier: LoyaltyTierRule['tier'],
    key: keyof LoyaltyTierRule,
    value: string | number,
  ) => {
    setForm((current) => ({
      ...current,
      loyaltyTierRules: current.loyaltyTierRules.map((rule) =>
        rule.tier === tier
          ? { ...rule, [key]: key === 'benefit' ? value : toNonNegativeInteger(value) }
          : rule,
      ),
    }));
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Cài đặt khách hàng"
      description="Quản lý nhóm khách hàng, bảng giá áp dụng và quy tắc tích điểm / hạng thẻ."
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <SettingsIcon size={18} />
        </div>
      }
      maxWidth="3xl"
      contentClassName="max-w-4xl"
    >
      <div className="-mx-5 -mt-4 mb-4">
        <PageTabs
          sticky={false}
          tabs={SETTINGS_TABS.map((t) =>
            t.id === 'groups' ? { ...t, badge: customerGroups.length } : t,
          )}
          activeTab={activeTab}
          onChange={setActiveTab}
        />
      </div>

      {activeTab === 'groups' ? (
        <FormSection
          title="Quản lý nhóm khách hàng"
          icon={<Tag size={15} />}
          actions={
            <button
              type="button"
              onClick={() => {
                setEditGroupMode((v) => !v);
                if (editGroupMode) setGroupForm(emptyGroupForm);
              }}
              className={editGroupMode ? uiButtonPrimaryClass : uiButtonSecondaryClass}
            >
              {editGroupMode ? <X size={14} /> : <Pencil size={14} />}
              {editGroupMode ? 'Xong' : 'Cập nhật'}
            </button>
          }
        >
          <div data-hotkey-scope className="space-y-4">
            {editGroupMode ? (
              <div
                className={cn(
                  'space-y-3 rounded-xl border p-3.5',
                  groupForm.id
                    ? 'border-primary-500/50 bg-primary-500/[0.04]'
                    : 'border-border bg-background-base',
                )}
              >
                {groupForm.id ? (
                  <div className="text-primary-600 dark:text-primary-400 flex items-center gap-1.5 text-[12.5px] font-semibold">
                    <Pencil size={13} />
                    Đang sửa nhóm:{' '}
                    <span className="text-foreground-base">{groupForm.name || '...'}</span>
                  </div>
                ) : null}

                <FormGrid cols={3}>
                  <FormField label="Tên nhóm" required>
                    <input
                      value={groupForm.name}
                      onChange={(event) =>
                        setGroupForm((current) => ({ ...current, name: event.target.value }))
                      }
                      placeholder="Khách lẻ"
                      className={uiInputClass}
                    />
                  </FormField>
                  <FormField label="Bảng giá">
                    <select
                      value={groupForm.priceBookId}
                      onChange={(event) =>
                        setGroupForm((current) => ({ ...current, priceBookId: event.target.value }))
                      }
                      className={uiSelectClass}
                    >
                      <option value="">Giá lẻ (mặc định)</option>
                      {priceBooks.map((pb) => (
                        <option key={pb.id} value={pb.id}>
                          {pb.name}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Chiết khấu (%)">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={groupForm.discount}
                      onChange={(event) =>
                        setGroupForm((current) => ({
                          ...current,
                          discount: Number(event.target.value),
                        }))
                      }
                      placeholder="0"
                      className={cn(uiInputClass, 'tabular-nums')}
                    />
                  </FormField>
                </FormGrid>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-foreground-muted text-[12px] font-medium">
                      Màu nhận diện:
                    </span>
                    {GROUP_COLOR_OPTIONS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Chọn màu ${color}`}
                        onClick={() => setGroupForm((current) => ({ ...current, color }))}
                        className={cn(
                          'h-6 w-6 rounded-full border-2 transition-transform hover:scale-105',
                          groupForm.color === color
                            ? 'border-foreground-base ring-primary-500/30 ring-2'
                            : 'border-transparent',
                        )}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    {groupForm.id ? (
                      <button
                        type="button"
                        onClick={() => setGroupForm(emptyGroupForm)}
                        className={uiButtonSecondaryClass}
                      >
                        <X size={14} />
                        Hủy sửa
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => groupMutation.mutate(groupForm)}
                      disabled={groupMutation.isPending || !groupForm.name.trim()}
                      data-hotkey-enter
                      className={uiButtonPrimaryClass}
                    >
                      {groupMutation.isPending ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Check size={14} />
                      )}
                      {groupForm.id ? 'Lưu nhóm' : 'Thêm nhóm'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            <DenseDataTable
              columns={groupColumns}
              isLoading={isLoadingGroups}
              isEmpty={!isLoadingGroups && customerGroups.length === 0}
              skeletonRows={4}
              emptyState={
                <EmptyState
                  icon={<Tag size={18} strokeWidth={1.75} />}
                  title="Chưa có nhóm khách hàng nào"
                  description="Bấm Cập nhật để thêm nhóm khách hàng và chính sách giá riêng."
                />
              }
            >
              {customerGroups.map((group) => (
                <tr
                  key={group.id}
                  className="bg-background-secondary hover:bg-table-row-hover h-[38px] transition-colors"
                >
                  <td className="border-border/60 border-b border-r px-2.5 py-1.5">
                    <div className="text-foreground-base flex items-center gap-2 font-semibold">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: group.color }}
                      />
                      <span className="truncate">{group.name}</span>
                    </div>
                  </td>
                  <td className="border-border/60 text-foreground-secondary border-b border-r px-2.5 py-1.5 text-[12.5px]">
                    {group.priceBook?.name ?? group.pricePolicy}
                  </td>
                  <td className="border-border/60 border-b border-r px-2.5 py-1.5 text-right">
                    <span className="border-primary-500/30 bg-primary-500/10 text-primary-700 dark:text-primary-300 inline-flex rounded-md border px-2 py-0.5 text-[11.5px] font-semibold tabular-nums">
                      -{group.discount}%
                    </span>
                  </td>
                  <td className="border-border/60 border-b border-r px-2.5 py-1.5 text-center last:border-r-0">
                    <button
                      type="button"
                      onClick={() => editGroupMode && setDefaultGroupMutation.mutate(group.id)}
                      disabled={!editGroupMode}
                      title={group.isDefault ? 'Nhóm mặc định' : 'Đặt làm mặc định'}
                      className={cn(
                        'inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors',
                        group.isDefault
                          ? 'bg-amber-500/12 text-amber-500'
                          : editGroupMode
                            ? 'text-foreground-muted hover:bg-background-tertiary hover:text-amber-500'
                            : 'text-foreground-muted/40 cursor-default',
                      )}
                    >
                      <Star size={14} fill={group.isDefault ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  {editGroupMode ? (
                    <td className="border-border/60 border-b px-2.5 py-1.5 text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setGroupForm({
                              id: group.id,
                              name: group.name,
                              color: group.color,
                              priceBookId: group.priceBookId ?? '',
                              discount: Number(group.discount || 0),
                              description: group.description || '',
                              isDefault: group.isDefault,
                            })
                          }
                          className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors"
                          title="Sửa nhóm"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (await confirmDialog(`Xóa nhóm "${group.name}"?`)) {
                              deleteGroupMutation.mutate(group.id);
                            }
                          }}
                          className="text-foreground-muted inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-rose-500/10 hover:text-rose-600"
                          title="Xóa nhóm"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </DenseDataTable>
          </div>
        </FormSection>
      ) : null}

      {activeTab === 'loyalty' ? (
        <FormSection
          title="Cấu hình tích điểm & Hạng thẻ"
          icon={<Trophy size={15} />}
          actions={
            editLoyaltyMode ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setForm(sanitizeLoyaltyConfig(parseLoyaltyConfig(configs)));
                    setEditLoyaltyMode(false);
                  }}
                  data-hotkey-esc
                  className={uiButtonSecondaryClass}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => saveConfigMutation.mutate(sanitizeLoyaltyConfig(form))}
                  disabled={saveConfigMutation.isPending || isLoadingConfigs || !hasUnsavedConfig}
                  data-hotkey-enter
                  className={uiButtonPrimaryClass}
                >
                  {saveConfigMutation.isPending ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Save size={14} />
                  )}
                  Lưu cấu hình
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setEditLoyaltyMode(true)}
                className={uiButtonSecondaryClass}
              >
                <Pencil size={14} />
                Cập nhật
              </button>
            )
          }
        >
          <div data-hotkey-scope className="space-y-4">
            {editLoyaltyMode ? (
              <>
                <FormGrid cols={4}>
                  <FormField label="Số tiền / 1 điểm (VND)">
                    <input
                      inputMode="numeric"
                      value={formatMoneyInput(form.loyaltySpendPerPoint)}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          loyaltySpendPerPoint: parseMoneyInput(event.target.value),
                        }))
                      }
                      className={cn(uiInputClass, 'tabular-nums')}
                    />
                  </FormField>
                  <FormField label="1 điểm quy đổi (VND)">
                    <input
                      inputMode="numeric"
                      value={formatMoneyInput(form.loyaltyPointValue)}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          loyaltyPointValue: parseMoneyInput(event.target.value),
                        }))
                      }
                      className={cn(uiInputClass, 'tabular-nums')}
                    />
                  </FormField>
                  <FormField label="Điểm hết hạn (tháng)">
                    <input
                      type="number"
                      min={0}
                      value={form.loyaltyPointExpiryMonths}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          loyaltyPointExpiryMonths: toNonNegativeInteger(event.target.value),
                        }))
                      }
                      className={cn(uiInputClass, 'tabular-nums')}
                    />
                  </FormField>
                  <FormField label="Giữ hạng (tháng)">
                    <input
                      type="number"
                      min={0}
                      value={form.loyaltyTierRetentionMonths}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          loyaltyTierRetentionMonths: toNonNegativeInteger(event.target.value),
                        }))
                      }
                      className={cn(uiInputClass, 'tabular-nums')}
                    />
                  </FormField>
                </FormGrid>

                <label className="border-border bg-background-base text-foreground-base flex cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={form.loyaltyExcludeDiscountedItems}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        loyaltyExcludeDiscountedItems: event.target.checked,
                      }))
                    }
                    className="border-input-border accent-primary-600 h-4 w-4 rounded"
                  />
                  <span>Không cộng điểm cho sản phẩm đang chiết khấu.</span>
                </label>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="border-border bg-background-base rounded-lg border px-3 py-2">
                  <p className="text-foreground-muted text-[11px]">Tỷ lệ tích điểm</p>
                  <p className="text-foreground-base mt-0.5 text-[13.5px] font-bold tabular-nums">
                    {formatMoneyInput(form.loyaltySpendPerPoint)} đ / 1 điểm
                  </p>
                </div>
                <div className="border-border bg-background-base rounded-lg border px-3 py-2">
                  <p className="text-foreground-muted text-[11px]">Giá trị quy đổi</p>
                  <p className="text-foreground-base mt-0.5 text-[13.5px] font-bold tabular-nums">
                    1 điểm = {formatMoneyInput(form.loyaltyPointValue)} đ
                  </p>
                </div>
                <div className="border-border bg-background-base rounded-lg border px-3 py-2">
                  <p className="text-foreground-muted text-[11px]">Hạn điểm</p>
                  <p className="text-foreground-base mt-0.5 text-[13.5px] font-bold tabular-nums">
                    {form.loyaltyPointExpiryMonths} tháng
                  </p>
                </div>
                <div className="border-border bg-background-base rounded-lg border px-3 py-2">
                  <p className="text-foreground-muted text-[11px]">Chu kỳ giữ hạng</p>
                  <p className="text-foreground-base mt-0.5 text-[13.5px] font-bold tabular-nums">
                    {form.loyaltyTierRetentionMonths} tháng
                  </p>
                </div>
              </div>
            )}

            <DenseDataTable columns={TIER_COLUMNS} isLoading={isLoadingConfigs} skeletonRows={4}>
              {form.loyaltyTierRules.map((rule) => (
                <tr key={rule.tier} className="bg-background-secondary h-[40px]">
                  <td className="border-border/60 border-b border-r px-2.5 py-1.5">
                    <TierChip tier={rule.tier} />
                  </td>
                  <td className="border-border/60 border-b border-r px-2.5 py-1.5 text-right tabular-nums">
                    {editLoyaltyMode ? (
                      <input
                        inputMode="numeric"
                        value={formatMoneyInput(rule.minSpent)}
                        onChange={(event) =>
                          handleTierRuleChange(
                            rule.tier,
                            'minSpent',
                            parseMoneyInput(event.target.value),
                          )
                        }
                        className={cn(uiInputClass, 'h-8 text-right tabular-nums')}
                      />
                    ) : (
                      <span className="text-foreground-base font-semibold">
                        {rule.minSpent.toLocaleString('vi-VN')}
                      </span>
                    )}
                  </td>
                  <td className="border-border/60 border-b border-r px-2.5 py-1.5 text-right tabular-nums">
                    {editLoyaltyMode ? (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={rule.discount}
                        onChange={(event) =>
                          handleTierRuleChange(rule.tier, 'discount', event.target.value)
                        }
                        className={cn(uiInputClass, 'h-8 text-right tabular-nums')}
                      />
                    ) : (
                      <span className="border-primary-500/30 bg-primary-500/10 text-primary-700 dark:text-primary-300 inline-flex rounded-md border px-2 py-0.5 text-[11.5px] font-semibold">
                        {rule.discount}%
                      </span>
                    )}
                  </td>
                  <td className="border-border/60 text-foreground-secondary border-b px-2.5 py-1.5 text-[12.5px]">
                    {editLoyaltyMode ? (
                      <input
                        value={rule.benefit}
                        onChange={(event) =>
                          handleTierRuleChange(rule.tier, 'benefit', event.target.value)
                        }
                        className={cn(uiInputClass, 'h-8')}
                      />
                    ) : (
                      rule.benefit || '—'
                    )}
                  </td>
                </tr>
              ))}
            </DenseDataTable>
          </div>
        </FormSection>
      ) : null}
    </AppDialog>
  );
}
