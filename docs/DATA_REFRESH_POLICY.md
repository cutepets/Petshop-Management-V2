# App Data Refresh Policy

## Activity refresh

Use the `activity` query policy for data that must stay fresh while a staff member is working with the current page, such as stock, availability, POS catalog data, and operational previews.

- The first interaction after idle triggers one immediate refetch for active queries.
- While the page remains active, the default interval is 5 seconds.
- Activity expires after 30 seconds without interaction.
- Hidden or unfocused browser tabs do not poll.
- Only queries currently mounted on the current page are refetched.
- Repeated clicks and keystrokes do not create one request per event.

Mark a query with `createActivityQueryMeta()` from `src/lib/query/activity-refresh`. A query may provide a justified custom interval with `createActivityQueryMeta(intervalMs)`.

## Other policies

- Event-driven data, notifications, SSE, WebSocket, payment streams, and AI streams keep their event transport and are not converted to activity polling.
- Static reference data should use a normal `staleTime` and explicit invalidation when it changes.
- Historical reports and audit data should refresh on mount, filter changes, or an explicit user action.
- Successful mutations must still invalidate or update affected query keys immediately. Activity refresh is only a synchronization fallback.

## Implementation rule

Avoid adding standalone `setInterval` or `refetchInterval` for business data. Use the shared activity policy so background tabs and idle screens do not consume resources.
