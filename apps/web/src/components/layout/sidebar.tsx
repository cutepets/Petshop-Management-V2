'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import * as Tooltip from '@radix-ui/react-tooltip';
import { PawPrint, Settings, X } from 'lucide-react';
import { api, SKIP_AUTH_REDIRECT_HEADER } from '@/lib/api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useModuleConfig } from '@/hooks/useModuleConfig';
import { useThemeStore } from '@/stores/theme.store';
import { cn } from '@/lib/utils';
import { canAccessNavItem, NAV_GROUPS, SETTINGS_PERMISSIONS, type NavItem } from './nav-config';

interface SidebarProps {
  /** Controlled tablet overlay drawer state (768px - 1023px) */
  tabletDrawerOpen?: boolean;
  onCloseTabletDrawer?: () => void;
}

function RailLink({
  item,
  isActive,
  expanded,
  onNavigate,
}: {
  item: NavItem;
  isActive: boolean;
  expanded: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;

  const linkNode = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'group relative flex h-9 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] transition-colors',
        expanded ? 'w-full justify-start' : 'mx-auto w-[42px] justify-center px-0',
        isActive
          ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300 font-semibold'
          : 'text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base font-medium',
      )}
    >
      {isActive ? (
        <span
          aria-hidden="true"
          className={cn(
            'bg-primary-600 dark:bg-primary-400 absolute bottom-1.5 top-1.5 w-[3px] rounded-r-full',
            expanded ? '-left-2' : '-left-[9px]',
          )}
        />
      ) : null}
      <Icon
        size={18}
        className={cn(
          'shrink-0 transition-transform',
          isActive
            ? 'text-primary-600 dark:text-primary-400'
            : 'opacity-80 group-hover:opacity-100',
        )}
      />
      {expanded ? <span className="truncate">{item.label}</span> : null}
    </Link>
  );

  if (expanded) return linkNode;

  return (
    <Tooltip.Root delayDuration={120}>
      <Tooltip.Trigger asChild>{linkNode}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="right"
          sideOffset={10}
          className="z-[80] rounded-md bg-slate-900 px-2.5 py-1 text-[11.5px] font-medium text-white shadow-md dark:bg-slate-100 dark:text-slate-900"
        >
          {item.label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Sidebar({ tabletDrawerOpen = false, onCloseTabletDrawer }: SidebarProps) {
  const pathname = usePathname();
  const { hasRole, hasAnyPermission } = useAuthorization();
  const { isSidebarOpen } = useThemeStore();
  const { isModuleActive } = useModuleConfig();

  const { data: config } = useQuery({
    queryKey: ['settings', 'configs'],
    queryFn: async () => {
      try {
        const res = await api.get('/settings/configs', {
          headers: { [SKIP_AUTH_REDIRECT_HEADER]: 'true' },
        });
        return res.data?.data || null;
      } catch {
        return null;
      }
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });

  const accessOpts = { hasRole, hasAnyPermission, isModuleActive };
  const canViewSettings =
    hasAnyPermission(SETTINGS_PERMISSIONS) || hasRole(['SUPER_ADMIN', 'ADMIN']);

  const renderNavBody = (expanded: boolean, onNavigate?: () => void) => (
    <>
      <div className="border-border flex h-[50px] shrink-0 items-center justify-between border-b px-3">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className={cn('flex min-w-0 items-center gap-2.5', !expanded && 'mx-auto justify-center')}
        >
          <div
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg',
              config?.shopLogo ? 'bg-transparent' : 'bg-primary-600 shadow-xs text-white',
            )}
          >
            {config?.shopLogo ? (
              <Image
                src={config.shopLogo}
                alt={config?.shopName || 'Logo'}
                width={32}
                height={32}
                className="h-full w-full object-contain"
                unoptimized
              />
            ) : (
              <PawPrint size={17} />
            )}
          </div>
          {expanded ? (
            <div className="min-w-0">
              <p className="text-foreground-base truncate text-[13.5px] font-bold leading-tight">
                {config?.shopName || 'PetShop'}
              </p>
              <p className="text-foreground-muted text-[9.5px] font-semibold uppercase tracking-wider">
                Management
              </p>
            </div>
          ) : null}
        </Link>

        {onNavigate && expanded ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Đóng thanh điều hướng"
            className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base rounded-lg p-1 lg:hidden"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      <nav
        aria-label="Điều hướng chính"
        className="no-scrollbar flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-2 py-2.5"
      >
        {NAV_GROUPS.map((navGroup, groupIndex) => {
          const visibleItems = navGroup.items.filter((item) => canAccessNavItem(item, accessOpts));
          if (visibleItems.length === 0) return null;

          return (
            <div key={groupIndex} className="flex flex-col gap-0.5">
              {navGroup.group ? (
                expanded ? (
                  <p className="text-foreground-muted/80 px-2.5 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider">
                    {navGroup.group}
                  </p>
                ) : (
                  <div className="bg-border mx-2 my-1.5 h-px" />
                )
              ) : null}

              {visibleItems.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <RailLink
                    key={item.href}
                    item={item}
                    isActive={isActive}
                    expanded={expanded}
                    onNavigate={onNavigate}
                  />
                );
              })}
            </div>
          );
        })}
      </nav>

      {canViewSettings ? (
        <div className="border-border shrink-0 border-t p-2">
          <RailLink
            item={{ label: 'Cài đặt', href: '/settings', icon: Settings }}
            isActive={pathname.startsWith('/settings')}
            expanded={expanded}
            onNavigate={onNavigate}
          />
        </div>
      ) : null}
    </>
  );

  return (
    <Tooltip.Provider>
      {/* Desktop (>=1024px) & Tablet (768-1023px) docked rail */}
      <aside
        data-app-shell-sidebar
        className={cn(
          'border-border bg-background-secondary hidden h-full shrink-0 select-none flex-col border-r transition-[width] duration-200 ease-out md:flex',
          'w-[60px]',
          isSidebarOpen && 'lg:w-[210px]',
        )}
      >
        {/* On tablet (md..lg-1), docked rail is always 60px compact */}
        <div className="flex h-full w-full flex-col lg:hidden">{renderNavBody(false)}</div>
        {/* On desktop (lg+), honors persisted expand/collapse state */}
        <div className="hidden h-full w-full flex-col lg:flex">{renderNavBody(isSidebarOpen)}</div>
      </aside>

      {/* Tablet Overlay Drawer (768px - 1023px) when user clicks menu button */}
      {tabletDrawerOpen ? (
        <div className="fixed inset-0 z-50 hidden md:block lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseTabletDrawer}
            aria-hidden="true"
          />
          <aside
            data-app-shell-sidebar
            className="border-border bg-background-secondary fixed inset-y-0 left-0 z-50 flex w-[224px] flex-col border-r shadow-2xl"
          >
            {renderNavBody(true, onCloseTabletDrawer)}
          </aside>
        </div>
      ) : null}
    </Tooltip.Provider>
  );
}
