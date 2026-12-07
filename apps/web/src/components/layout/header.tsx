'use client';

import Image from 'next/image';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  ChevronDown,
  ExternalLink,
  Menu,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { settingsApi } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { useAuthStore } from '@/stores/auth.store';
import { useThemeStore } from '@/stores/theme.store';
import { UserSettingsDrawer } from './user-settings-drawer';
import { useAuthorization } from '@/hooks/useAuthorization';
import { cn } from '@/lib/utils';

const CustomerSettingsDrawer = dynamic(
  () =>
    import('@/app/(dashboard)/customers/_components/customer-settings-drawer').then(
      (mod) => mod.CustomerSettingsDrawer,
    ),
  { ssr: false },
);

const InventorySettingsDrawer = dynamic(
  () =>
    import('@/components/products/inventory-settings-drawer').then(
      (mod) => mod.InventorySettingsDrawer,
    ),
  { ssr: false },
);

const CashbookSettingsDrawer = dynamic(
  () =>
    import('@/app/(dashboard)/finance/_components/cashbook-settings-drawer').then(
      (mod) => mod.CashbookSettingsDrawer,
    ),
  { ssr: false },
);

const PetSettingsModal = dynamic(
  () =>
    import('@/app/(dashboard)/pets/_components/pet-settings-modal').then(
      (mod) => mod.PetSettingsModal,
    ),
  { ssr: false },
);

function resolveHeaderTitle(pathname: string) {
  if (pathname.startsWith('/pos')) return 'POS / Bán nhanh';
  if (pathname.startsWith('/settings')) return 'Cài đặt hệ thống';
  if (pathname.startsWith('/finance')) return 'Sổ quỹ';
  if (pathname.startsWith('/products')) return 'Sản phẩm';
  if (pathname.startsWith('/orders')) return 'Quản lý Đơn hàng';
  if (pathname.startsWith('/customers')) return 'Khách hàng';
  if (pathname.startsWith('/pets')) return 'Thú cưng';
  if (pathname.startsWith('/promotions')) return 'Khuyến mãi';
  if (pathname.startsWith('/reports')) return 'Báo cáo bán hàng';
  if (pathname.startsWith('/inventory/stock')) return 'Tồn kho';
  if (pathname.startsWith('/inventory/suppliers')) return 'Nhà cung cấp';
  if (pathname.startsWith('/inventory/receipts')) return 'Phiếu nhập';
  if (pathname.startsWith('/equipment')) return 'Thiết bị';
  if (pathname.startsWith('/staff')) return 'Nhân viên';
  if (pathname.startsWith('/dashboard')) return 'Tổng quan';
  if (pathname.startsWith('/grooming')) return 'Spa & Grooming';
  if (pathname.startsWith('/hotel')) return 'Pet Hotel';
  return '';
}

export interface CompactHeaderProps {
  onMenuClick?: () => void;
  rightExtra?: React.ReactNode;
}

export function CompactHeader({ onMenuClick, rightExtra }: CompactHeaderProps) {
  const { user, allowedBranches, workspaces, activeBranchId, switchBranch, switchWorkspace } =
    useAuthStore();
  const { toggleSidebar } = useThemeStore();
  const { hasPermission, allowedBranchIds } = useAuthorization();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  const [showBranchDropdown, setShowBranchDropdown] = useState(false);
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showCustomerSettingsDrawer, setShowCustomerSettingsDrawer] = useState(false);
  const [showInventorySettingsDrawer, setShowInventorySettingsDrawer] = useState(false);
  const [showCashbookSettingsDrawer, setShowCashbookSettingsDrawer] = useState(false);
  const [showPetSettings, setShowPetSettings] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const pageTitle = resolveHeaderTitle(pathname);

  const canManageCustomerSettings = hasPermission('customer.update');
  const canManagePetSettings = hasPermission('pet.update');
  const canManageCashbookSettings = hasPermission('settings.app.update');
  const canOpenInventorySettings =
    hasPermission('product.read') ||
    hasPermission('product.create') ||
    hasPermission('product.update') ||
    hasPermission('product.delete') ||
    hasPermission('settings.pricing_policy.manage');
  const canManageGroomingSettings = hasPermission('grooming.update');

  const { data: branches } = useQuery({
    queryKey: ['settings', 'branches', user?.workspaceId ?? 'legacy'],
    queryFn: settingsApi.getBranches,
    staleTime: 5 * 60 * 1000,
  });

  const displayBranches = useMemo(() => {
    const sourceBranches = (branches && branches.length > 0 ? branches : allowedBranches) ?? [];
    const activeBranches = sourceBranches.filter((branch: any) => branch?.isActive !== false);

    if (!user?.workspaceId && hasPermission('branch.access.all')) {
      return activeBranches;
    }

    return activeBranches.filter((branch: any) => allowedBranchIds.includes(branch.id));
  }, [allowedBranchIds, allowedBranches, branches, hasPermission, user?.workspaceId]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowBranchDropdown(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!displayBranches.length) return;
    if (activeBranchId && displayBranches.some((branch: any) => branch.id === activeBranchId))
      return;
    switchBranch(displayBranches[0]!.id);
  }, [activeBranchId, displayBranches, switchBranch]);

  const activeBranchName =
    displayBranches?.find((branch: any) => branch.id === activeBranchId)?.name ||
    'Chi nhánh hệ thống';

  return (
    <header
      data-app-shell-header
      className="border-border bg-background-secondary sticky top-0 z-30 flex h-[50px] w-full shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-5"
    >
      {/* Left: Menu + Single-line Page Title + Contextual Settings */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={onMenuClick ?? toggleSidebar}
          aria-label="Mở rộng / thu gọn điều hướng"
          title="Mở rộng / thu gọn thanh điều hướng"
          className="border-border bg-background-secondary text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors"
        >
          <Menu size={17} />
        </button>

        {pageTitle ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="text-foreground-base truncate text-[14.5px] font-semibold tracking-tight sm:text-[15.5px]">
              {pageTitle}
            </h1>

            {pathname === '/customers' && canManageCustomerSettings ? (
              <button
                type="button"
                onClick={() => setShowCustomerSettingsDrawer(true)}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 rounded-lg p-1.5 transition-colors"
                title="Cài đặt khách hàng"
              >
                <Settings size={16} />
              </button>
            ) : null}
            {pathname.startsWith('/finance') && canManageCashbookSettings ? (
              <button
                type="button"
                onClick={() => setShowCashbookSettingsDrawer(true)}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 rounded-lg p-1.5 transition-colors"
                title="Cài đặt sổ quỹ"
              >
                <Settings size={16} />
              </button>
            ) : null}
            {pathname.startsWith('/pets') && canManagePetSettings ? (
              <button
                type="button"
                onClick={() => setShowPetSettings(true)}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 rounded-lg p-1.5 transition-colors"
                title="Cài đặt Pet"
              >
                <Settings size={16} />
              </button>
            ) : null}
            {pathname === '/products' && canOpenInventorySettings ? (
              <button
                type="button"
                onClick={() => setShowInventorySettingsDrawer(true)}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 rounded-lg p-1.5 transition-colors"
                title="Cấu hình kho"
              >
                <Settings size={16} />
              </button>
            ) : null}
            {pathname.startsWith('/grooming') && canManageGroomingSettings ? (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('openGroomingSettings'))}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 rounded-lg p-1.5 transition-colors"
                title="Cài đặt bảng giá Spa & Grooming"
              >
                <Settings size={16} />
              </button>
            ) : null}
            {pathname.startsWith('/hotel') && hasPermission('hotel.update') ? (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('openHotelSettings'))}
                className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 rounded-lg p-1.5 transition-colors"
                title="Cài đặt bảng giá Hotel"
              >
                <Settings size={16} />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Right: Optional extra + POS + Branch Switcher + User Chip */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        {rightExtra}

        <button
          type="button"
          onClick={() => window.open('/pos', '_blank')}
          title="POS - Bán nhanh"
          className="bg-primary-600 shadow-xs hover:bg-primary-700 inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold text-white transition-colors sm:px-3"
        >
          <ShoppingCart size={14} />
          <span>POS</span>
          <ExternalLink size={11} className="hidden opacity-80 sm:inline" />
        </button>

        {user ? (
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setShowBranchDropdown((prev) => !prev)}
              className="border-border bg-background-base text-foreground-base hover:bg-background-tertiary inline-flex h-8 max-w-[130px] items-center gap-1.5 rounded-lg border px-2 text-[12.5px] font-medium transition-colors sm:max-w-[190px] sm:px-2.5"
            >
              <span className="bg-primary-600 dark:bg-primary-400 h-2 w-2 shrink-0 rounded-full" />
              <span className="truncate">{activeBranchName}</span>
              <ChevronDown
                size={13}
                className={cn(
                  'text-foreground-muted shrink-0 transition-transform',
                  showBranchDropdown && 'rotate-180',
                )}
              />
            </button>

            {showBranchDropdown ? (
              <div className="border-border bg-background-secondary absolute right-0 top-full z-50 mt-1.5 w-64 overflow-hidden rounded-xl border shadow-lg">
                {workspaces.length > 1 ? (
                  <>
                    <div className="border-border bg-background-base border-b px-3 py-2">
                      <p className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
                        Workspace
                      </p>
                    </div>
                    <div className="max-h-[160px] overflow-y-auto p-1">
                      {workspaces.map((workspace) => (
                        <button
                          key={workspace.id}
                          type="button"
                          disabled={isSwitchingWorkspace || workspace.id === user.workspaceId}
                          onClick={async () => {
                            if (workspace.id === user.workspaceId) return;
                            setIsSwitchingWorkspace(true);
                            try {
                              await switchWorkspace(workspace.id);
                              await queryClient.invalidateQueries();
                              setShowBranchDropdown(false);
                              toast.success(`Đã chuyển sang workspace: ${workspace.name}`);
                              router.refresh();
                            } catch {
                              toast.error('Không thể chuyển workspace');
                            } finally {
                              setIsSwitchingWorkspace(false);
                            }
                          }}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors',
                            workspace.id === user.workspaceId
                              ? 'bg-primary-500/10 text-primary-700 dark:text-primary-400 font-semibold'
                              : 'text-foreground-base hover:bg-background-tertiary',
                          )}
                        >
                          <Building2 size={14} className="shrink-0" />
                          <span className="truncate">{workspace.name}</span>
                          {workspace.id === user.workspaceId ? (
                            <Check size={14} className="text-primary-600 ml-auto shrink-0" />
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}

                <div className="border-border bg-background-base border-b px-3 py-2">
                  <p className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
                    Chi nhánh thao tác
                  </p>
                </div>
                <div className="max-h-[260px] overflow-y-auto p-1">
                  {displayBranches?.map((branch: any) => (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => {
                        switchBranch(branch.id);
                        setShowBranchDropdown(false);
                        toast.success(`Đã chuyển sang chi nhánh: ${branch.name}`);
                        router.refresh();
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                        branch.id === activeBranchId
                          ? 'bg-primary-500/10 text-primary-700 dark:text-primary-400'
                          : 'text-foreground-base hover:bg-background-tertiary',
                      )}
                    >
                      <div className="min-w-0">
                        <span className="block truncate text-[13px] font-medium">
                          {branch.name}
                        </span>
                        {branch.address ? (
                          <span className="text-foreground-muted block truncate text-[11px]">
                            {branch.address}
                          </span>
                        ) : null}
                      </div>
                      {branch.id === activeBranchId ? (
                        <Check size={14} className="text-primary-600 shrink-0" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {user ? (
          <button
            type="button"
            onClick={() => setShowDrawer(true)}
            aria-label="Cài đặt tài khoản"
            className="hover:bg-background-tertiary flex items-center gap-2 rounded-lg px-1 py-0.5 text-left transition-colors"
          >
            <div className="hidden text-right md:block">
              <p className="text-foreground-base max-w-[130px] truncate text-[12.5px] font-semibold leading-tight">
                {user.fullName}
              </p>
              <p className="text-primary-600 dark:text-primary-400 text-[11px] font-medium leading-tight">
                @{user.username}
              </p>
            </div>
            <div className="bg-primary-600 shadow-xs flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg text-[12.5px] font-bold text-white">
              {user.avatar ? (
                <Image
                  src={user.avatar}
                  alt={user.fullName}
                  className="h-full w-full object-cover"
                  width={32}
                  height={32}
                  unoptimized
                />
              ) : (
                user.fullName[0]?.toUpperCase()
              )}
            </div>
          </button>
        ) : null}
      </div>

      <UserSettingsDrawer isOpen={showDrawer} onClose={() => setShowDrawer(false)} />
      {showCustomerSettingsDrawer ? (
        <CustomerSettingsDrawer
          isOpen={showCustomerSettingsDrawer}
          onClose={() => setShowCustomerSettingsDrawer(false)}
        />
      ) : null}
      {showInventorySettingsDrawer ? (
        <InventorySettingsDrawer
          isOpen={showInventorySettingsDrawer}
          onClose={() => setShowInventorySettingsDrawer(false)}
        />
      ) : null}
      {showCashbookSettingsDrawer ? (
        <CashbookSettingsDrawer
          isOpen={showCashbookSettingsDrawer}
          onClose={() => setShowCashbookSettingsDrawer(false)}
        />
      ) : null}
      {showPetSettings ? (
        <PetSettingsModal open={showPetSettings} onClose={() => setShowPetSettings(false)} />
      ) : null}
    </header>
  );
}

export const Header = CompactHeader;
