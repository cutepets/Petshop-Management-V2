'use client';

import React from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PageTabItem = {
  id: string;
  label: string;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  badge?: string | number;
};

export interface PageTabsProps {
  /** Primary tabs shown directly in the 1-row horizontal strip */
  tabs: PageTabItem[];
  /** Secondary tabs grouped neatly inside a dropdown menu (e.g. "Hệ thống") */
  overflowTabs?: PageTabItem[];
  /** Label for the overflow dropdown trigger */
  overflowLabel?: string;
  /** Heading inside the overflow dropdown menu */
  overflowHeading?: string;
  activeTab: string;
  onChange: (tabId: string) => void;
  /** Optional right-side metadata / actions */
  rightSlot?: React.ReactNode;
  /** Sticky offset class (default top-0 inside scrollable <main>) */
  sticky?: boolean;
  /** Fluid width (up to 2400px) for MISA data-list pages; default false locks to 1520px for forms */
  fluid?: boolean;
  className?: string;
}

export function PageTabs({
  tabs,
  overflowTabs = [],
  overflowLabel = 'Hệ thống',
  overflowHeading = 'Cấu hình nâng cao',
  activeTab,
  onChange,
  rightSlot,
  sticky = true,
  className,
}: PageTabsProps) {
  const activeOverflowTab = overflowTabs.find((tab) => tab.id === activeTab);

  return (
    <div
      className={cn(
        'border-border bg-background-secondary w-full min-w-0 shrink-0 border-b',
        sticky && 'z-25 sticky top-0',
        className,
      )}
    >
      <div className="flex h-[40px] w-full min-w-0 items-center justify-between gap-2 px-3 sm:px-4">
        <div
          role="tablist"
          aria-orientation="horizontal"
          className="no-scrollbar flex h-full min-w-0 flex-1 items-center justify-start gap-0.5 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChange(tab.id)}
                className={cn(
                  'relative inline-flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-[13px] transition-colors sm:px-3',
                  isActive
                    ? 'text-primary-700 dark:text-primary-400 font-semibold'
                    : 'text-foreground-muted hover:text-foreground-base font-medium',
                )}
              >
                {Icon ? (
                  <Icon
                    size={14}
                    className={cn(
                      'shrink-0',
                      isActive ? 'text-primary-600 dark:text-primary-400' : 'opacity-75',
                    )}
                  />
                ) : null}
                <span>{tab.label}</span>
                {tab.badge !== undefined ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums',
                      isActive
                        ? 'bg-primary-500/15 text-primary-700 dark:text-primary-300'
                        : 'bg-background-tertiary text-foreground-muted',
                    )}
                  >
                    {tab.badge}
                  </span>
                ) : null}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="bg-primary-600 dark:bg-primary-400 absolute inset-x-2 bottom-0 h-[2px] rounded-t-sm"
                  />
                ) : null}
              </button>
            );
          })}

          {overflowTabs.length > 0 ? (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label={overflowLabel}
                  className={cn(
                    'relative inline-flex h-full shrink-0 items-center gap-1 whitespace-nowrap px-2.5 text-[13px] outline-none transition-colors sm:px-3',
                    activeOverflowTab
                      ? 'text-primary-700 dark:text-primary-400 font-semibold'
                      : 'text-foreground-muted hover:text-foreground-base font-medium',
                  )}
                >
                  {activeOverflowTab?.icon ? (
                    <activeOverflowTab.icon
                      size={14}
                      className="text-primary-600 dark:text-primary-400 shrink-0"
                    />
                  ) : null}
                  <span>
                    {activeOverflowTab
                      ? `${overflowLabel}: ${activeOverflowTab.label}`
                      : overflowLabel}
                  </span>
                  <ChevronDown size={13} className="shrink-0 opacity-75" />
                  {activeOverflowTab ? (
                    <span
                      aria-hidden="true"
                      className="bg-primary-600 dark:bg-primary-400 absolute inset-x-2 bottom-0 h-[2px] rounded-t-sm"
                    />
                  ) : null}
                </button>
              </DropdownMenu.Trigger>

              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="start"
                  sideOffset={4}
                  className="border-border bg-background-secondary z-50 min-w-[210px] overflow-hidden rounded-xl border p-1.5 shadow-lg"
                >
                  <div className="text-foreground-muted px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider">
                    {overflowHeading}
                  </div>
                  {overflowTabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <DropdownMenu.Item
                        key={tab.id}
                        onSelect={() => onChange(tab.id)}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] outline-none transition-colors',
                          isActive
                            ? 'bg-primary-500/10 text-primary-700 dark:text-primary-400 font-semibold'
                            : 'text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary font-medium',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          {Icon ? <Icon size={14} className="shrink-0 opacity-80" /> : null}
                          <span>{tab.label}</span>
                        </span>
                        {isActive ? (
                          <Check size={14} className="text-primary-600 shrink-0" />
                        ) : null}
                      </DropdownMenu.Item>
                    );
                  })}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          ) : null}
        </div>

        {rightSlot ? (
          <div className="hidden shrink-0 items-center gap-2 xl:flex">{rightSlot}</div>
        ) : null}
      </div>
    </div>
  );
}
