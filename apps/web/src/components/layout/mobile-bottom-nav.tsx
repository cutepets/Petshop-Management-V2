'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ExternalLink,
  LayoutDashboard,
  LayoutGrid,
  Package,
  ReceiptText,
  ShoppingCart,
  X,
} from 'lucide-react';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useModuleConfig } from '@/hooks/useModuleConfig';
import { cn } from '@/lib/utils';
import {
  canAccessNavItem,
  NAV_GROUPS,
  SETTINGS_NAV_ITEM,
  SETTINGS_PERMISSIONS,
} from './nav-config';

const PRIMARY_MOBILE_HREFS = new Set(['/dashboard', '/orders', '/products']);

interface MobileBottomNavProps {
  moreOpen: boolean;
  onOpenMore: () => void;
  onCloseMore: () => void;
}

export function MobileBottomNav({ moreOpen, onOpenMore, onCloseMore }: MobileBottomNavProps) {
  const pathname = usePathname();
  const { hasRole, hasAnyPermission } = useAuthorization();
  const { isModuleActive } = useModuleConfig();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Auto-hide when real mobile virtual keyboard shrinks visualViewport significantly
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const handleResize = () => {
      const ratio = vv.height / window.innerHeight;
      setKeyboardOpen(ratio < 0.72);
    };
    vv.addEventListener('resize', handleResize);
    return () => vv.removeEventListener('resize', handleResize);
  }, []);

  // Close sheet when route changes
  useEffect(() => {
    onCloseMore();
  }, [pathname, onCloseMore]);

  // Hide completely on POS fullscreen or login routes
  if (pathname.startsWith('/pos') || pathname.startsWith('/login')) {
    return null;
  }

  const accessOpts = { hasRole, hasAnyPermission, isModuleActive };
  const canViewSettings =
    hasAnyPermission(SETTINGS_PERMISSIONS) || hasRole(['SUPER_ADMIN', 'ADMIN']);

  const primaryTabs = [
    {
      label: 'Tổng',
      href: '/dashboard',
      icon: LayoutDashboard,
      isActive: pathname === '/dashboard' || pathname.startsWith('/dashboard/'),
    },
    {
      label: 'Bán',
      href: '/orders',
      icon: ReceiptText,
      isActive: pathname === '/orders' || pathname.startsWith('/orders/'),
    },
    {
      label: 'Hàng',
      href: '/products',
      icon: Package,
      isActive: pathname === '/products' || pathname.startsWith('/products/'),
    },
  ];

  const isOnMoreRoute = !primaryTabs.some((t) => t.isActive);

  const sheetGroups = NAV_GROUPS.map((group) => ({
    title: group.group || 'Chung',
    items: group.items.filter(
      (item) => !PRIMARY_MOBILE_HREFS.has(item.href) && canAccessNavItem(item, accessOpts),
    ),
  })).filter((g) => g.items.length > 0);

  return (
    <>
      {!keyboardOpen ? (
        <nav
          data-mobile-bottom-nav
          aria-label="Điều hướng nhanh trên di động"
          className="adaptive-bottom-nav border-border bg-background-secondary z-40 shrink-0 border-t shadow-[0_-2px_10px_rgba(15,23,42,0.05)] md:hidden"
        >
          <div className="grid grid-cols-4 items-stretch">
            {primaryTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={tab.isActive ? 'page' : undefined}
                  className={cn(
                    'relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] transition-colors',
                    tab.isActive
                      ? 'text-primary-700 dark:text-primary-400 font-bold'
                      : 'text-foreground-muted hover:text-foreground-base font-medium',
                  )}
                >
                  {tab.isActive ? (
                    <span
                      aria-hidden="true"
                      className="bg-primary-600 dark:bg-primary-400 absolute left-[22%] right-[22%] top-0 h-[2.5px] rounded-b-full"
                    />
                  ) : null}
                  <Icon size={20} />
                  <span>{tab.label}</span>
                </Link>
              );
            })}

            <button
              type="button"
              onClick={onOpenMore}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              className={cn(
                'relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] transition-colors',
                moreOpen || isOnMoreRoute
                  ? 'text-primary-700 dark:text-primary-400 font-bold'
                  : 'text-foreground-muted hover:text-foreground-base font-medium',
              )}
            >
              {moreOpen || isOnMoreRoute ? (
                <span
                  aria-hidden="true"
                  className="bg-primary-600 dark:bg-primary-400 absolute left-[22%] right-[22%] top-0 h-[2.5px] rounded-b-full"
                />
              ) : null}
              <LayoutGrid size={20} />
              <span>Thêm</span>
            </button>
          </div>
        </nav>
      ) : null}

      {/* Mobile "Thêm" Bottom Sheet */}
      {moreOpen ? (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Danh mục chức năng"
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={onCloseMore}
            aria-hidden="true"
          />
          <div className="pb-safe border-border bg-background-secondary fixed inset-x-0 bottom-0 z-50 flex max-h-[84dvh] flex-col rounded-t-2xl border-t shadow-2xl">
            <div className="bg-border mx-auto mb-1 mt-2 h-1 w-10 shrink-0 rounded-full" />
            <div className="border-border flex shrink-0 items-center justify-between border-b px-4 py-2.5">
              <h2 className="text-foreground-base text-[14.5px] font-bold">Danh mục chức năng</h2>
              <button
                type="button"
                onClick={onCloseMore}
                aria-label="Đóng"
                className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base flex h-8 w-8 items-center justify-center rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
              {/* Quick POS launch */}
              <button
                type="button"
                onClick={() => {
                  onCloseMore();
                  window.open('/pos', '_blank');
                }}
                className="bg-primary-600 shadow-xs hover:bg-primary-700 flex min-h-[48px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-white transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                    <ShoppingCart size={17} />
                  </span>
                  <span>
                    <span className="block text-[13px] font-bold leading-tight">
                      Mở POS bán nhanh
                    </span>
                    <span className="block text-[11px] text-white/80">
                      Màn hình thu ngân toàn màn hình
                    </span>
                  </span>
                </span>
                <ExternalLink size={15} className="opacity-85" />
              </button>

              {sheetGroups.map((group) => (
                <div key={group.title}>
                  <p className="text-foreground-muted mb-2 text-[10.5px] font-bold uppercase tracking-wider">
                    {group.title}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive =
                        pathname === item.href || pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onCloseMore}
                          className={cn(
                            'flex min-h-[52px] items-center gap-2.5 rounded-xl border p-2.5 transition-colors',
                            isActive
                              ? 'border-primary-500/40 bg-primary-500/10 text-primary-700 dark:text-primary-300'
                              : 'border-border bg-background-base text-foreground-base hover:border-primary-400/50 hover:bg-background-tertiary',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                              isActive
                                ? 'bg-primary-500 text-white'
                                : 'bg-primary-500/10 text-primary-600 dark:text-primary-400',
                            )}
                          >
                            <Icon size={16} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[12.5px] font-semibold leading-tight">
                              {item.label}
                            </span>
                            {item.description ? (
                              <span className="text-foreground-muted mt-0.5 block truncate text-[10.5px]">
                                {item.description}
                              </span>
                            ) : null}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              {canViewSettings ? (
                <div>
                  <p className="text-foreground-muted mb-2 text-[10.5px] font-bold uppercase tracking-wider">
                    Hệ thống
                  </p>
                  <Link
                    href={SETTINGS_NAV_ITEM.href}
                    onClick={onCloseMore}
                    className={cn(
                      'flex min-h-[52px] items-center gap-2.5 rounded-xl border p-2.5 transition-colors',
                      pathname.startsWith('/settings')
                        ? 'border-primary-500/40 bg-primary-500/10 text-primary-700 dark:text-primary-300'
                        : 'border-border bg-background-base text-foreground-base hover:border-primary-400/50 hover:bg-background-tertiary',
                    )}
                  >
                    <span className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                      <SETTINGS_NAV_ITEM.icon size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-semibold leading-tight">
                        Cài đặt hệ thống
                      </span>
                      <span className="text-foreground-muted mt-0.5 block truncate text-[10.5px]">
                        Cửa hàng, chi nhánh, thanh toán, mẫu in...
                      </span>
                    </span>
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
