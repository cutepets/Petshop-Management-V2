'use client';

import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  Settings,
  WalletCards,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { settingsApi, type CashbookCategory } from '@/lib/api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormGrid,
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

type CashbookCategoryType = 'INCOME' | 'EXPENSE';

type CategoryCardProps = {
  type: CashbookCategoryType;
  title: string;
  subtitle: string;
  icon: ComponentType<{ size?: number; className?: string }>;
};

type BranchReserveSetting = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  cashReserveTargetAmount?: number | null;
};

function normalizeText(value: string) {
  return value.trim().toLowerCase();
}

function formatCurrency(value: number | null | undefined) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(Number(value) || 0));
}

function parseAmount(value: string) {
  const parsed = Number(value.replace(/\D/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function CategoryCard({ type, title, subtitle, icon: Icon }: CategoryCardProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['settings', 'cashbook-categories', type],
    queryFn: () => settingsApi.getCashbookCategories(type),
  });

  const normalizedDraft = normalizeText(draft);
  const activeEditingItem = editingId
    ? (items.find((item) => item.id === editingId) ?? null)
    : null;

  const filteredItems = useMemo(() => {
    if (!normalizedDraft) return items;
    return items.filter((item) => normalizeText(item.name).includes(normalizedDraft));
  }, [items, normalizedDraft]);

  const hasExactMatch = items.some(
    (item) => item.id !== editingId && normalizeText(item.name) === normalizedDraft,
  );

  const refreshCategories = () => {
    queryClient.invalidateQueries({ queryKey: ['settings', 'cashbook-categories'] });
  };

  const resetDraft = () => {
    setDraft('');
    setEditingId(null);
  };

  const createCategory = useMutation({
    mutationFn: (name: string) => settingsApi.createCashbookCategory({ type, name }),
    onSuccess: () => {
      toast.success(`Đã thêm ${type === 'INCOME' ? 'danh mục thu' : 'danh mục chi'}`);
      resetDraft();
      refreshCategories();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể thêm danh mục');
    },
  });

  const updateCategory = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      settingsApi.updateCashbookCategory(id, { name }),
    onSuccess: () => {
      toast.success('Đã cập nhật danh mục');
      resetDraft();
      refreshCategories();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể cập nhật danh mục');
    },
  });

  const deleteCategory = useMutation({
    mutationFn: (id: string) => settingsApi.deleteCashbookCategory(id),
    onSuccess: () => {
      toast.success('Đã xóa danh mục');
      resetDraft();
      refreshCategories();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể xóa danh mục');
    },
  });

  const isSubmitting = createCategory.isPending || updateCategory.isPending;

  const submitCreateOrUpdate = () => {
    const value = draft.trim();
    if (!value || hasExactMatch || isSubmitting) return;

    if (editingId) {
      updateCategory.mutate({ id: editingId, name: value });
      return;
    }

    createCategory.mutate(value);
  };

  return (
    <FormSection
      title={title}
      description={subtitle}
      icon={<Icon size={15} />}
      actions={
        <span className="bg-primary-500/12 text-primary-700 dark:text-primary-400 inline-flex min-w-7 items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
          {items.length}
        </span>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div className="relative">
            <Search
              size={14}
              className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  submitCreateOrUpdate();
                }
                if (event.key === 'Escape') {
                  resetDraft();
                }
              }}
              placeholder={
                activeEditingItem
                  ? `Sửa: ${activeEditingItem.name}`
                  : type === 'INCOME'
                    ? 'Tìm hoặc thêm danh mục thu'
                    : 'Tìm hoặc thêm danh mục chi'
              }
              className={cn(uiInputClass, 'pl-9 pr-8')}
            />

            {draft || editingId ? (
              <button
                type="button"
                onClick={resetDraft}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md transition-colors"
                title="Xóa nội dung"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={submitCreateOrUpdate}
            disabled={!draft.trim() || hasExactMatch || isSubmitting}
            className={uiButtonPrimaryClass}
          >
            {isSubmitting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : editingId ? (
              <Check size={14} />
            ) : (
              <Plus size={14} />
            )}
            {editingId ? 'Lưu' : 'Thêm'}
          </button>
        </div>

        {isLoading ? (
          <div className="text-foreground-muted flex h-20 items-center justify-center">
            <Loader2 size={16} className="animate-spin" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="border-border bg-background-base text-foreground-muted rounded-lg border border-dashed px-3 py-4 text-[13px]">
            {draft.trim()
              ? 'Không tìm thấy danh mục phù hợp. Bấm Thêm để tạo mới.'
              : 'Chưa có danh mục nào.'}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {filteredItems.map((item: CashbookCategory) => (
              <div
                key={item.id}
                className="border-border bg-background-base inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-[12.5px]"
              >
                <span className="text-foreground-base truncate font-medium">{item.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(item.id);
                    setDraft(item.name);
                  }}
                  className="text-foreground-muted hover:bg-primary-500/10 hover:text-primary-600 dark:hover:text-primary-400 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors"
                  title={`Sửa "${item.name}"`}
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirmDialog(`Xóa "${item.name}"?`)) {
                      deleteCategory.mutate(item.id);
                    }
                  }}
                  className="text-foreground-muted inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                  title={`Xóa "${item.name}"`}
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </FormSection>
  );
}

function ReserveTargetCard() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthorization();
  const canManageReserve = hasPermission('branch.update') || hasPermission('settings.app.update');
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const branchesQuery = useQuery({
    queryKey: ['settings', 'branches', 'cash-reserve-target'],
    queryFn: () => settingsApi.getBranches() as Promise<BranchReserveSetting[]>,
  });

  useEffect(() => {
    if (!branchesQuery.data) return;
    setDrafts(
      Object.fromEntries(
        branchesQuery.data.map((branch) => [
          branch.id,
          String(Math.max(0, Math.round(Number(branch.cashReserveTargetAmount) || 0))),
        ]),
      ),
    );
  }, [branchesQuery.data]);

  const updateReserveTargets = useMutation({
    mutationFn: async () => {
      const branches = branchesQuery.data ?? [];
      const dirtyBranches = branches
        .map((branch) => {
          const nextAmount = parseAmount(drafts[branch.id] ?? '');
          const currentAmount = Math.max(
            0,
            Math.round(Number(branch.cashReserveTargetAmount) || 0),
          );
          return nextAmount !== currentAmount ? { branchId: branch.id, amount: nextAmount } : null;
        })
        .filter(Boolean) as Array<{ branchId: string; amount: number }>;

      if (dirtyBranches.length === 0) return 0;

      await Promise.all(
        dirtyBranches.map((item) =>
          settingsApi.updateBranch(item.branchId, { cashReserveTargetAmount: item.amount }),
        ),
      );

      return dirtyBranches.length;
    },
    onSuccess: (updatedCount) => {
      if (!updatedCount) {
        toast.info('Không có thay đổi tồn két');
        return;
      }

      toast.success(`Đã lưu tồn két cho ${updatedCount} chi nhánh`);
      queryClient.invalidateQueries({ queryKey: ['settings', 'branches'] });
      queryClient.invalidateQueries({ queryKey: ['finance', 'cash-vault'] });
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể lưu cấu hình tồn két');
    },
  });

  const branches = branchesQuery.data ?? [];

  return (
    <FormSection
      title="Tồn két chi nhánh"
      description="Thiết lập mức tiền cần để lại trong két cho từng chi nhánh."
      icon={<WalletCards size={15} />}
      className="md:col-span-2"
      actions={
        <button
          type="button"
          onClick={() => updateReserveTargets.mutate()}
          disabled={!canManageReserve || updateReserveTargets.isPending || branchesQuery.isLoading}
          className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-xs')}
        >
          {updateReserveTargets.isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Check size={14} />
          )}
          Lưu
        </button>
      }
    >
      {branchesQuery.isLoading ? (
        <div className="text-foreground-muted flex h-20 items-center justify-center">
          <Loader2 size={16} className="animate-spin" />
        </div>
      ) : branches.length === 0 ? (
        <div className="border-border bg-background-base text-foreground-muted rounded-lg border border-dashed px-3 py-4 text-[13px]">
          Chưa có chi nhánh để cấu hình tồn két.
        </div>
      ) : (
        <div className="space-y-2">
          {branches.map((branch) => {
            const inputValue =
              drafts[branch.id] ??
              String(Math.max(0, Math.round(Number(branch.cashReserveTargetAmount) || 0)));
            return (
              <div
                key={branch.id}
                className="border-border bg-background-base grid items-center gap-2.5 rounded-lg border px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_160px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <p className="text-foreground-base truncate text-[13px] font-semibold">
                    {branch.name}
                  </p>
                  <span className="bg-primary-500/12 text-primary-700 dark:text-primary-400 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    {branch.code}
                  </span>
                  {branch.isActive ? null : (
                    <span className="shrink-0 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                      Tạm ngưng
                    </span>
                  )}
                </div>

                <input
                  value={inputValue ? formatCurrency(parseAmount(inputValue)) : ''}
                  disabled={!canManageReserve || updateReserveTargets.isPending}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [branch.id]: event.target.value,
                    }))
                  }
                  className={cn(uiInputClass, 'text-right font-semibold tabular-nums')}
                  placeholder="0"
                />
              </div>
            );
          })}
        </div>
      )}
    </FormSection>
  );
}

interface CashbookSettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CashbookSettingsDrawer({ isOpen, onClose }: CashbookSettingsDrawerProps) {
  const { hasPermission } = useAuthorization();
  const canManageCategories = hasPermission('settings.app.update');

  useEffect(() => {
    if (isOpen && !canManageCategories) {
      onClose();
    }
  }, [canManageCategories, isOpen, onClose]);

  if (!canManageCategories) return null;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Cấu hình Sổ quỹ"
      description="Quản lý danh mục thu chi và tồn két cho từng chi nhánh"
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <Settings size={17} />
        </div>
      }
      maxWidth="3xl"
      contentClassName="max-w-4xl"
      footer={
        <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
          Đóng
        </button>
      }
    >
      <FormGrid cols={2} className="gap-3.5">
        <CategoryCard
          type="INCOME"
          title="Danh mục Thu"
          subtitle="Gắn vào phiếu thu trong sổ quỹ"
          icon={ArrowUpCircle}
        />
        <CategoryCard
          type="EXPENSE"
          title="Danh mục Chi"
          subtitle="Gắn vào phiếu chi trong sổ quỹ"
          icon={ArrowDownCircle}
        />
        <ReserveTargetCard />
      </FormGrid>
    </AppDialog>
  );
}
