'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/stores/auth.store';
import { registerWebMcpTools } from '@/lib/webmcp/tool-registry';

export function WebMcpDeclarativeTools() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  useEffect(() => {
    if (!hasHydrated) return;

    return registerWebMcpTools(Boolean(user));
  }, [hasHydrated, user]);

  return null;
}
