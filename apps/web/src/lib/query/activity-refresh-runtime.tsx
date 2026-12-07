'use client';

import { useEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { activityRefreshController, isActivityRefreshQuery } from './activity-refresh';

const ACTIVITY_EVENTS: Array<keyof DocumentEventMap> = [
  'pointerdown',
  'keydown',
  'touchstart',
  'wheel',
];

export function ActivityRefreshRuntime({ queryClient }: { queryClient: QueryClient }) {
  useEffect(() => {
    let lastEventAt = 0;

    const refreshOnActivity = () => {
      const now = Date.now();
      if (now - lastEventAt < 250) return;
      lastEventAt = now;

      if (!activityRefreshController.markActivity()) return;

      void queryClient.refetchQueries({
        type: 'active',
        predicate: (query) => isActivityRefreshQuery(query),
      });
    };

    ACTIVITY_EVENTS.forEach((eventName) =>
      document.addEventListener(eventName, refreshOnActivity, { passive: true }),
    );
    window.addEventListener('focus', refreshOnActivity);
    document.addEventListener('visibilitychange', refreshOnActivity);

    return () => {
      ACTIVITY_EVENTS.forEach((eventName) =>
        document.removeEventListener(eventName, refreshOnActivity),
      );
      window.removeEventListener('focus', refreshOnActivity);
      document.removeEventListener('visibilitychange', refreshOnActivity);
    };
  }, [queryClient]);

  return null;
}
