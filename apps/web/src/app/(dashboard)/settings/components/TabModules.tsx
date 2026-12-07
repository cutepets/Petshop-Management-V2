'use client';

import React from 'react';
import {
  AlertCircle,
  BadgePercent,
  Box,
  CheckCircle2,
  Hotel,
  Loader2,
  MonitorSmartphone,
  Package,
  PawPrint,
  Scissors,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { FormGrid, FormSection } from '@/components/ui/form-layout';

type ModuleConfig = {
  key: string;
  displayName: string;
  description: string;
  isActive: boolean;
  isCore: boolean;
  icon: string;
  sortOrder: number;
  version: string;
};

const MODULE_ICON_BY_KEY = {
  pet: PawPrint,
  hotel: Hotel,
  grooming: Scissors,
  equipment: MonitorSmartphone,
  promotions: BadgePercent,
} as const;

const MODULE_ICON_BY_NAME = {
  BadgePercent,
  Box,
  Hotel,
  MonitorSmartphone,
  Package,
  PawPrint,
  Scissors,
} as const;

function resolveModuleIcon(module: ModuleConfig) {
  const iconName = String(module.icon ?? '').trim();
  const Icon =
    MODULE_ICON_BY_NAME[iconName as keyof typeof MODULE_ICON_BY_NAME] ??
    MODULE_ICON_BY_KEY[module.key as keyof typeof MODULE_ICON_BY_KEY];

  if (Icon) {
    return <Icon size={20} strokeWidth={1.9} />;
  }

  return <span className="text-base">{iconName || '📦'}</span>;
}

function ModuleCard({
  module,
  onToggle,
  isToggling,
}: {
  module: ModuleConfig;
  onToggle: (key: string, isActive: boolean) => void;
  isToggling: boolean;
}) {
  return (
    <div
      className={cn(
        'bg-background-base flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors',
        module.isActive
          ? 'border-border hover:border-primary-500/40'
          : 'border-border/70 opacity-75',
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border',
            module.isActive
              ? 'border-primary-500/25 bg-primary-500/10 text-primary-600 dark:text-primary-400'
              : 'border-border bg-background-tertiary text-foreground-muted',
          )}
        >
          {resolveModuleIcon(module)}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-foreground-base truncate text-[13.5px] font-semibold">
              {module.displayName}
            </h3>
            {module.isCore ? <span className="badge-warning text-[10px]">Cốt lõi</span> : null}
          </div>
          <p className="text-foreground-muted mt-0.5 line-clamp-2 text-xs">{module.description}</p>
        </div>

        {!module.isCore ? (
          <button
            type="button"
            disabled={isToggling}
            onClick={() => onToggle(module.key, !module.isActive)}
            className={cn(
              'focus-visible:ring-primary-500/40 relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2',
              module.isActive ? 'bg-primary-600' : 'bg-input-border',
              isToggling && 'cursor-not-allowed opacity-55',
            )}
            title={module.isActive ? 'Tắt module này' : 'Bật module này'}
          >
            <span
              className={cn(
                'shadow-xs absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all',
                module.isActive ? 'left-[22px]' : 'left-0.5',
              )}
            />
            {isToggling ? (
              <span className="absolute inset-0 flex items-center justify-center">
                <Loader2 size={11} className="animate-spin text-white" />
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
        {module.isActive ? (
          <span className="badge-success">
            <CheckCircle2 size={11} />
            Đang hoạt động
          </span>
        ) : (
          <span className="badge-gray">
            <AlertCircle size={11} />
            Đã tắt
          </span>
        )}
        <span className="text-foreground-muted text-[11px] font-medium">v{module.version}</span>
      </div>

      {!module.isActive && !module.isCore ? (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-700 dark:text-amber-300">
          Module đang tắt — API và giao diện liên quan sẽ trả về lỗi 403.
        </div>
      ) : null}
    </div>
  );
}

export function TabModules() {
  const queryClient = useQueryClient();
  const [togglingKey, setTogglingKey] = React.useState<string | null>(null);

  const {
    data: modules = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['settings', 'modules'],
    queryFn: async () => {
      const response = await api.get('/settings/modules');
      return response.data.data as ModuleConfig[];
    },
  });

  const mutationToggle = useMutation({
    mutationFn: async ({ key, isActive }: { key: string; isActive: boolean }) => {
      const response = await api.patch(`/settings/modules/${key}`, { isActive });
      return response.data.data as ModuleConfig;
    },
    onMutate: ({ key }) => setTogglingKey(key),
    onSuccess: (updated) => {
      toast.success(
        updated.isActive
          ? `Đã bật module "${updated.displayName}"`
          : `Đã tắt module "${updated.displayName}"`,
      );
      queryClient.invalidateQueries({ queryKey: ['settings', 'modules'] });
    },
    onError: () => {
      toast.error('Không thể thay đổi trạng thái module. Vui lòng thử lại.');
    },
    onSettled: () => setTogglingKey(null),
  });

  const handleToggle = async (key: string, isActive: boolean) => {
    if (togglingKey) return;
    if (
      !isActive &&
      !(await confirmDialog(
        'Bạn chắc chắn muốn TẮT module này? Tất cả chức năng liên quan sẽ ngừng hoạt động.',
      ))
    ) {
      return;
    }
    mutationToggle.mutate({ key, isActive });
  };

  const activeCount = modules.filter((m) => m.isActive && !m.isCore).length;
  const totalCount = modules.filter((m) => !m.isCore).length;

  return (
    <FormSection
      title="Quản lý Module nghiệp vụ"
      description="Bật/tắt các phân hệ mở rộng ngay lập tức không cần khởi động lại hệ thống."
      icon={<Package size={15} />}
      actions={
        !isLoading && !isError ? (
          <span className="badge-primary">
            <Box size={12} />
            {activeCount}/{totalCount} đang bật
          </span>
        ) : null
      }
      bodyClassName="space-y-4"
    >
      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="text-primary-500 animate-spin" size={24} />
        </div>
      ) : isError ? (
        <div className="text-foreground-muted flex h-48 flex-col items-center justify-center gap-2 text-sm">
          <AlertCircle size={24} className="text-red-500" />
          Không thể tải dữ liệu module. Vui lòng thử lại.
        </div>
      ) : modules.length === 0 ? (
        <div className="border-border text-foreground-muted flex h-40 items-center justify-center rounded-xl border border-dashed text-sm">
          Chưa có module nào được cài đặt.
        </div>
      ) : (
        <FormGrid cols={3}>
          {modules.map((module) => (
            <ModuleCard
              key={module.key}
              module={module}
              onToggle={handleToggle}
              isToggling={togglingKey === module.key}
            />
          ))}
        </FormGrid>
      )}

      {!isLoading && !isError && modules.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-blue-500/20 bg-blue-500/5 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>
            Chỉ <strong>Quản trị viên chính (Super Admin)</strong> mới có quyền thay đổi cài đặt
            module. Việc tắt module áp dụng tức thì trên API và thanh điều hướng.
          </span>
        </div>
      ) : null}
    </FormSection>
  );
}
