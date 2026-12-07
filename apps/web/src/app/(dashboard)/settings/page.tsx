'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  ArrowRightLeft,
  Bell,
  Bot,
  Check,
  Database,
  FileText,
  History,
  Info,
  MapPin,
  Moon,
  Package,
  Palette,
  PlugZap,
  Printer,
  Store,
  Zap,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useAuthorization } from '@/hooks/useAuthorization';
import { cn } from '@/lib/utils';
import { ThemeTogglePremium } from '@/components/ui/dark-mode-button';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { FormGrid, FormSection, FormWorkspace, uiInputClass } from '@/components/ui/form-layout';
import { StickyActionBar } from '@/components/ui/sticky-action-bar';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { useThemeStore } from '@/stores/theme.store';
import { useAnimationStore, type AnimConfig } from '@/stores/animation.store';

function SettingsTabSkeleton() {
  return (
    <div className="space-y-3.5">
      <div className="bg-background-tertiary h-10 w-64 animate-pulse rounded-lg" />
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <div className="border-border bg-background-secondary h-64 animate-pulse rounded-xl border lg:col-span-8" />
        <div className="border-border bg-background-secondary h-64 animate-pulse rounded-xl border lg:col-span-4" />
      </div>
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-3">
        <div className="border-border bg-background-secondary h-36 animate-pulse rounded-xl border" />
        <div className="border-border bg-background-secondary h-36 animate-pulse rounded-xl border" />
        <div className="border-border bg-background-secondary h-36 animate-pulse rounded-xl border" />
      </div>
    </div>
  );
}

const TabGeneral = dynamic(
  () => import('./components/TabGeneral').then((mod) => ({ default: mod.TabGeneral })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabBranches = dynamic(
  () => import('./components/TabBranches').then((mod) => ({ default: mod.TabBranches })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabPayments = dynamic(
  () => import('./components/TabPayments').then((mod) => ({ default: mod.TabPayments })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabPrintTemplates = dynamic(
  () =>
    import('./components/TabPrintTemplates').then((mod) => ({
      default: mod.TabPrintTemplates,
    })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabBackup = dynamic(
  () => import('./components/TabBackup').then((mod) => ({ default: mod.TabBackup })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabStorageAssets = dynamic(
  () =>
    import('./components/TabStorageAssets').then((mod) => ({
      default: mod.TabStorageAssets,
    })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabNotifications = dynamic(
  () =>
    import('./components/TabNotifications').then((mod) => ({
      default: mod.TabNotifications,
    })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabHistory = dynamic(
  () => import('./components/TabHistory').then((mod) => ({ default: mod.TabHistory })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabModules = dynamic(
  () => import('./components/TabModules').then((mod) => ({ default: mod.TabModules })),
  { loading: () => <SettingsTabSkeleton /> },
);
const TabSapoIntegration = dynamic(
  () =>
    import('./components/TabSapoIntegration').then((mod) => ({
      default: mod.TabSapoIntegration,
    })),
  { loading: () => <SettingsTabSkeleton /> },
);
const AiSettingsPage = dynamic(() => import('./ai/page'), {
  loading: () => <SettingsTabSkeleton />,
});
const TabAbout = dynamic(
  () => import('./components/TabAbout').then((mod) => ({ default: mod.TabAbout })),
  { loading: () => <SettingsTabSkeleton /> },
);

type SettingsTabConfig = PageTabItem & {
  group: 'primary' | 'system';
  anyPermissions?: string[];
  superAdminOnly?: boolean;
};

const THEME_COLORS = [
  { label: 'Xanh rừng (Mặc định)', value: '#196d43' },
  { label: 'Xanh ngọc sâu', value: '#0f766e' },
  { label: 'Xanh dương', value: '#2563eb' },
  { label: 'Tím trầm', value: '#8b5cf6' },
  { label: 'Hồng trầm', value: '#ec4899' },
  { label: 'Cam đất', value: '#f97316' },
  { label: 'Đỏ trầm', value: '#ef4444' },
  { label: 'Vàng hổ phách', value: '#eab308' },
];

const SETTINGS_PAGE_PERMISSIONS = [
  'settings.app.read',
  'settings.app.update',
  'settings.audit_log.read',
  'settings.pricing_policy.manage',
  'settings.payment.manage',
  'settings.template.manage',
  'settings.order_flow.manage',
  'settings.return_reason.manage',
  'branch.read',
];

const SETTINGS_TABS: SettingsTabConfig[] = [
  {
    id: 'general',
    label: 'Cửa hàng',
    icon: Store,
    group: 'primary',
    anyPermissions: ['settings.app.read', 'settings.app.update'],
  },
  {
    id: 'branches',
    label: 'Chi nhánh',
    icon: MapPin,
    group: 'primary',
    anyPermissions: ['branch.read', 'branch.create', 'branch.update', 'branch.delete'],
  },
  {
    id: 'payments',
    label: 'Thanh toán',
    icon: ArrowRightLeft,
    group: 'primary',
    anyPermissions: ['settings.payment.manage'],
  },
  {
    id: 'print-templates',
    label: 'Mẫu in',
    icon: Printer,
    group: 'primary',
    anyPermissions: ['settings.template.manage'],
  },
  {
    id: 'theme',
    label: 'Giao diện',
    icon: Palette,
    group: 'primary',
  },
  {
    id: 'notifications',
    label: 'Thông báo',
    icon: Bell,
    group: 'primary',
    anyPermissions: ['settings.app.read', 'settings.app.update'],
  },
  {
    id: 'storage-assets',
    label: 'Quản lý file',
    icon: FileText,
    group: 'primary',
    anyPermissions: ['settings.app.read', 'settings.app.update'],
  },
  {
    id: 'history',
    label: 'Lịch sử',
    icon: History,
    group: 'primary',
    anyPermissions: ['settings.audit_log.read'],
  },
  {
    id: 'backup',
    label: 'Backup dữ liệu',
    icon: Database,
    group: 'system',
    superAdminOnly: true,
  },
  {
    id: 'modules',
    label: 'Quản lý Module',
    icon: Package,
    group: 'system',
    superAdminOnly: true,
  },
  {
    id: 'sapo',
    label: 'Tích hợp Sapo',
    icon: PlugZap,
    group: 'system',
    superAdminOnly: true,
  },
  {
    id: 'ai',
    label: 'Trợ lý AI',
    icon: Bot,
    group: 'system',
    anyPermissions: ['ai.manage_credentials', 'ai.manage_definitions'],
  },
  {
    id: 'about',
    label: 'Giới thiệu',
    icon: Info,
    group: 'system',
  },
];

export default function SettingsPage() {
  const router = useRouter();
  const { hasAnyPermission, hasRole, isLoading } = useAuthorization();
  const [activeTab, setActiveTab] = useState<string>('general');

  const canAccessSettings =
    hasAnyPermission(SETTINGS_PAGE_PERMISSIONS) || hasRole(['SUPER_ADMIN', 'ADMIN']);

  const visibleTabs = useMemo(
    () =>
      SETTINGS_TABS.filter((tab) => {
        if (tab.superAdminOnly) return hasRole(['SUPER_ADMIN']);
        if (!tab.anyPermissions || tab.anyPermissions.length === 0) return true;
        return hasAnyPermission(tab.anyPermissions);
      }),
    [hasAnyPermission, hasRole],
  );

  const { primaryTabs, overflowTabs } = useMemo(() => {
    const primary = visibleTabs.filter((tab) => tab.group === 'primary');
    const system = visibleTabs.filter((tab) => tab.group === 'system');
    if (primary.length === 0) {
      return { primaryTabs: system, overflowTabs: [] as SettingsTabConfig[] };
    }
    return { primaryTabs: primary, overflowTabs: system };
  }, [visibleTabs]);

  useEffect(() => {
    if (isLoading) return;

    if (!canAccessSettings) {
      router.replace('/dashboard');
      return;
    }

    if (visibleTabs.length > 0 && !visibleTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(visibleTabs[0]!.id);
    }
  }, [activeTab, canAccessSettings, isLoading, router, visibleTabs]);

  if (isLoading) {
    return (
      <FormWorkspace>
        <SettingsTabSkeleton />
      </FormWorkspace>
    );
  }

  if (!canAccessSettings) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  const renderActiveTab = () => {
    switch (activeTab) {
      case 'payments':
        return <TabPayments />;
      case 'general':
        return <TabGeneral />;
      case 'branches':
        return <TabBranches />;
      case 'print-templates':
        return <TabPrintTemplates />;
      case 'backup':
        return <TabBackup />;
      case 'storage-assets':
        return <TabStorageAssets />;
      case 'notifications':
        return <TabNotifications />;
      case 'history':
        return <TabHistory />;
      case 'modules':
        return <TabModules />;
      case 'sapo':
        return <TabSapoIntegration />;
      case 'ai':
        return <AiSettingsPage />;
      case 'about':
        return <TabAbout />;
      case 'theme':
      default:
        return <ThemeTabComponent />;
    }
  };

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col">
      <PageTabs
        tabs={primaryTabs}
        overflowTabs={overflowTabs}
        overflowLabel="Hệ thống"
        overflowHeading="Cấu hình nâng cao"
        activeTab={activeTab}
        onChange={setActiveTab}
        rightSlot={
          <span className="text-foreground-muted text-[11.5px] font-medium">
            {visibleTabs.length} danh mục cài đặt
          </span>
        }
      />

      <FormWorkspace className="flex-1">
        <div key={activeTab} className="animate-fade-in min-w-0">
          {renderActiveTab()}
        </div>
      </FormWorkspace>
    </div>
  );
}

function ThemeTabComponent() {
  const { theme } = useTheme();
  const primaryColor = useThemeStore((state) => state.primaryColor);
  const setPrimaryColor = useThemeStore((state) => state.setPrimaryColor);
  const [savedConfig, setSavedConfig] = useState(false);

  const { pageTransition, modalAnimation, hoverEffect, themeTransition, setAnim } =
    useAnimationStore();

  const handleSave = () => {
    setSavedConfig(true);
    toast.success('Đã lưu cài đặt giao diện');
    setTimeout(() => setSavedConfig(false), 2000);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <FormGrid cols={12}>
        <FormSection
          className="lg:col-span-5"
          title="Chế độ hiển thị"
          description="Chuyển nhanh giữa nền sáng phẳng và nền tối giảm chói mắt."
          icon={<Moon size={15} />}
        >
          <div className="border-border bg-background-base flex items-center gap-4 rounded-xl border p-4">
            <ThemeTogglePremium />
            <div className="min-w-0">
              <p className="text-foreground-base text-[13.5px] font-semibold">
                {theme === 'dark' ? 'Giao diện tối (Dark)' : 'Giao diện sáng (Light)'}
              </p>
              <p className="text-foreground-muted mt-0.5 text-[12px]">
                {theme === 'dark'
                  ? 'Giảm chói mắt khi làm việc buổi tối'
                  : 'Nền phẳng sáng rõ, độ tương phản cao'}
              </p>
            </div>
          </div>
        </FormSection>

        <FormSection
          className="lg:col-span-7"
          title="Màu chủ đạo thương hiệu"
          description="Áp dụng tức thì cho nút hành động chính, tab đang chọn và thanh điều hướng."
          icon={<Palette size={15} />}
        >
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {THEME_COLORS.map((color) => {
              const isSelected = primaryColor === color.value;
              return (
                <button
                  key={color.value}
                  type="button"
                  onClick={() => setPrimaryColor(color.value)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[12.5px] font-medium transition-colors',
                    isSelected
                      ? 'border-primary-500 bg-primary-500/10 text-foreground-base'
                      : 'border-border bg-background-base text-foreground-secondary hover:border-input-border hover:bg-background-tertiary',
                  )}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-full border border-black/10"
                    style={{ background: color.value }}
                  />
                  <span className="truncate">{color.label}</span>
                  {isSelected ? (
                    <Check
                      size={14}
                      className="text-primary-600 dark:text-primary-400 ml-auto shrink-0"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </FormSection>
      </FormGrid>

      <FormSection
        title="Hiệu ứng và hoạt ảnh"
        description="Bật/tắt từng hiệu ứng và tùy chỉnh thời lượng (ms) để tối ưu độ mượt."
        icon={<Zap size={15} />}
      >
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          <AnimRow
            label="Chuyển trang / tab"
            description="Fade khi đổi nội dung trang và tab"
            config={pageTransition}
            onChange={(patch: Partial<AnimConfig>) => setAnim('pageTransition', patch)}
          />
          <AnimRow
            label="Mở modal / drawer"
            description="Hiệu ứng khi mở hộp thoại hoặc ngăn kéo"
            config={modalAnimation}
            onChange={(patch: Partial<AnimConfig>) => setAnim('modalAnimation', patch)}
          />
          <AnimRow
            label="Hover và micro-animation"
            description="Transition trên nút và hàng dữ liệu"
            config={hoverEffect}
            onChange={(patch: Partial<AnimConfig>) => setAnim('hoverEffect', patch)}
          />
          <AnimRow
            label="Chuyển sáng / tối"
            description="Transition nền khi đổi chế độ màu"
            config={themeTransition}
            onChange={(patch: Partial<AnimConfig>) => setAnim('themeTransition', patch)}
          />
        </div>
      </FormSection>

      <StickyActionBar
        statusText="Các thay đổi giao diện được áp dụng trực tiếp trên thiết bị này"
        isSaved={savedConfig}
        onSave={handleSave}
        saveLabel="Lưu cài đặt"
      />
    </div>
  );
}

function AnimRow({
  label,
  description,
  config,
  onChange,
}: {
  label: string;
  description: string;
  config: AnimConfig;
  onChange: (patch: Partial<AnimConfig>) => void;
}) {
  return (
    <div className="border-border bg-background-base flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-foreground-base text-[13px] font-semibold">{label}</div>
        <div className="text-foreground-muted mt-0.5 text-[11.5px]">{description}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => onChange({ enabled: !config.enabled })}
          className={cn(
            'inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold transition-colors',
            config.enabled
              ? 'border-primary-500/30 bg-primary-500/12 text-primary-700 dark:text-primary-400'
              : 'border-border bg-background-secondary text-foreground-muted',
          )}
        >
          {config.enabled ? 'Đang bật' : 'Đã tắt'}
        </button>
        <label className="text-foreground-muted flex items-center gap-1.5 text-xs">
          <input
            type="number"
            min={0}
            step={50}
            value={config.durationMs}
            onChange={(event) => onChange({ durationMs: Number(event.target.value) || 0 })}
            disabled={!config.enabled}
            className={cn(uiInputClass, 'h-8 w-20 px-2.5 text-right tabular-nums')}
          />
          <span>ms</span>
        </label>
      </div>
    </div>
  );
}
