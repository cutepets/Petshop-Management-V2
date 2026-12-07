'use client';

import React, { useCallback, useState } from 'react';
import { useThemeStore } from '@/stores/theme.store';
import { Sidebar } from './sidebar';
import { CompactHeader } from './header';
import { MobileBottomNav } from './mobile-bottom-nav';
import { PageTransition } from './page-transition';
import { GlobalKeyboardShortcuts } from './global-keyboard-shortcuts';
import { AiChatWidget } from '@/components/ai-chat-widget';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { toggleSidebar } = useThemeStore();
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const handleCloseTabletDrawer = useCallback(() => setTabletDrawerOpen(false), []);
  const handleOpenMobileMore = useCallback(() => setMobileMoreOpen(true), []);
  const handleCloseMobileMore = useCallback(() => setMobileMoreOpen(false), []);

  const handleMenuClick = useCallback(() => {
    if (typeof window === 'undefined') {
      toggleSidebar();
      return;
    }
    const width = window.innerWidth;
    if (width < 768) {
      setMobileMoreOpen((prev) => !prev);
    } else if (width < 1024) {
      setTabletDrawerOpen((prev) => !prev);
    } else {
      toggleSidebar();
    }
  }, [toggleSidebar]);

  return (
    <div className="bg-background-base text-foreground-base flex h-[100dvh] h-screen w-full overflow-hidden">
      <GlobalKeyboardShortcuts />
      <Sidebar tabletDrawerOpen={tabletDrawerOpen} onCloseTabletDrawer={handleCloseTabletDrawer} />

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <CompactHeader onMenuClick={handleMenuClick} />

        <main className="relative flex min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <PageTransition>{children}</PageTransition>
        </main>

        <MobileBottomNav
          moreOpen={mobileMoreOpen}
          onOpenMore={handleOpenMobileMore}
          onCloseMore={handleCloseMobileMore}
        />

        <AiChatWidget />
      </div>
    </div>
  );
}
