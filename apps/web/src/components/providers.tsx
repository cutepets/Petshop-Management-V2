'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { ThemeProvider } from 'next-themes';
import { ThemeInjector } from './theme-injector';
import { MSWProvider } from './providers/MSWProvider';
import { AnimationProvider } from './providers/AnimationProvider';
import { AuthBootstrap } from './auth-bootstrap';
import { PasswordChangePrompt } from './account/PasswordChangePrompt';
import { ConfirmationProvider } from './ui/confirmation-provider';
import { WebMcpDeclarativeTools } from './webmcp-declarative-tools';
import { WORKSPACE_CHANGED_EVENT } from '@/stores/auth.store';
import { getActivityRefetchInterval } from '@/lib/query/activity-refresh';
import { ActivityRefreshRuntime } from '@/lib/query/activity-refresh-runtime';

const ReactQueryDevtoolsLazy =
  process.env.NODE_ENV === 'development'
    ? dynamic(
        () =>
          import('@tanstack/react-query-devtools').then((mod) => ({
            default: mod.ReactQueryDevtools,
          })),
        { ssr: false },
      )
    : null;

function DevOnlyQueryDevtools() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted || !ReactQueryDevtoolsLazy) return null;
  return (
    <div className="hidden lg:block">
      <ReactQueryDevtoolsLazy initialIsOpen={false} buttonPosition="bottom-left" />
    </div>
  );
}

function isRecoverableAssetLoadError(reason: unknown) {
  const message =
    reason instanceof Error
      ? reason.message
      : typeof reason === 'string'
        ? reason
        : String((reason as { message?: unknown })?.message ?? reason ?? '');

  return [
    'ChunkLoadError',
    'Loading chunk',
    'failed to fetch dynamically imported module',
    'Importing a module script failed',
    'CSS_CHUNK_LOAD_FAILED',
    'Failed to load script',
  ].some((pattern) => message.toLowerCase().includes(pattern.toLowerCase()));
}

function RecoverFromStaleBuild() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof window === 'undefined') return;

    const reloadKey = 'petshop-stale-build-reloaded';
    const reloadOnce = (reason: unknown) => {
      if (!isRecoverableAssetLoadError(reason)) return;
      if (window.sessionStorage.getItem(reloadKey) === '1') return;

      window.sessionStorage.setItem(reloadKey, '1');
      window.location.reload();
    };

    const handleError = (event: ErrorEvent) => reloadOnce(event.error ?? event.message);
    const handleRejection = (event: PromiseRejectionEvent) => reloadOnce(event.reason);
    const clearReloadMarker = window.setTimeout(() => {
      window.sessionStorage.removeItem(reloadKey);
    }, 30_000);

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);

    return () => {
      window.clearTimeout(clearReloadMarker);
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000, // Plan A: 30s default prevents redundant tab-switch refetches; mutations invalidate immediately
            gcTime: 10 * 60_000,
            retry: 1,
            refetchInterval: getActivityRefetchInterval,
            refetchIntervalInBackground: false,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );

  useEffect(() => {
    const clearWorkspaceCache = () => {
      queryClient.clear();
    };

    window.addEventListener(WORKSPACE_CHANGED_EVENT, clearWorkspaceCache);
    return () => window.removeEventListener(WORKSPACE_CHANGED_EVENT, clearWorkspaceCache);
  }, [queryClient]);

  return (
    <MSWProvider>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <ThemeInjector />
        <AnimationProvider />
        <RecoverFromStaleBuild />
        <QueryClientProvider client={queryClient}>
          <ActivityRefreshRuntime queryClient={queryClient} />
          <ConfirmationProvider>
            <AuthBootstrap />
            <WebMcpDeclarativeTools />
            <PasswordChangePrompt />
            {children}
            <Toaster
              position="bottom-right"
              richColors
              closeButton
              offset={{ bottom: 68, right: 16 }}
              mobileOffset={{ bottom: 72, left: 12, right: 12 }}
              toastOptions={{
                duration: 3000,
              }}
            />
          </ConfirmationProvider>
          <DevOnlyQueryDevtools />
        </QueryClientProvider>
      </ThemeProvider>
    </MSWProvider>
  );
}
