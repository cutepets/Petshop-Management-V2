export const ACTIVITY_REFRESH_INTERVAL_MS = 5_000;
export const ACTIVITY_IDLE_TIMEOUT_MS = 30_000;

export type ActivityQueryMeta = {
  refreshPolicy: 'activity';
  refreshIntervalMs?: number;
};

type QueryWithMeta = {
  meta?: unknown;
};

function isRefreshableWindow() {
  if (typeof document === 'undefined') return false;
  if (document.visibilityState !== 'visible') return false;
  return typeof document.hasFocus !== 'function' || document.hasFocus();
}

class ActivityRefreshController {
  private lastActivityAt = 0;

  isActive() {
    return (
      this.lastActivityAt > 0 &&
      Date.now() - this.lastActivityAt < ACTIVITY_IDLE_TIMEOUT_MS &&
      isRefreshableWindow()
    );
  }

  markActivity() {
    const wasActive = this.isActive();
    if (!isRefreshableWindow()) return false;

    this.lastActivityAt = Date.now();
    return !wasActive;
  }
}

export const activityRefreshController = new ActivityRefreshController();

export function createActivityQueryMeta(
  refreshIntervalMs = ACTIVITY_REFRESH_INTERVAL_MS,
): ActivityQueryMeta {
  return {
    refreshPolicy: 'activity',
    refreshIntervalMs,
  };
}

export function isActivityRefreshQuery(query: QueryWithMeta) {
  return (query.meta as ActivityQueryMeta | undefined)?.refreshPolicy === 'activity';
}

export function getActivityRefetchInterval(query: QueryWithMeta) {
  if (!isActivityRefreshQuery(query) || !activityRefreshController.isActive()) return false;

  const intervalMs = Number(
    (query.meta as ActivityQueryMeta | undefined)?.refreshIntervalMs ??
      ACTIVITY_REFRESH_INTERVAL_MS,
  );
  return Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : ACTIVITY_REFRESH_INTERVAL_MS;
}
