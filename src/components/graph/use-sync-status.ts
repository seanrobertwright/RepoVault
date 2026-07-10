"use client";

import { useQuery } from "@tanstack/react-query";

/**
 * GitGowen sync-status polling hook + pure helpers (D-05, GRAPH-02).
 *
 * `useSyncStatus` polls `GET /api/sync/repo/[owner]/[name]/status` ONLY while a
 * sync is in flight — the interval is derived from the polled status by the pure
 * `syncPollInterval` decision function, which returns `false` (stop) the moment
 * the sync leaves the {queued,running} set (T-24-05-04). The hook never accepts
 * any repo identifier other than the route's `owner`/`name`: the status route
 * resolves the repo from the session user, which is what keeps one user from
 * reading another user's sync state (T-24-05-02).
 *
 * `classifySyncError` maps the server-written `lastError` string to a UI-safe
 * `{ kind, retryAt }` and NEVER returns the raw error text (T-24-05-03).
 */

/** D-05: status poll cadence, inside the 1–2s band. */
export const POLL_INTERVAL_MS = 1500;

/** SyncJob.status plus the synthetic "idle" the status route returns. */
export type SyncStatusValue =
  | "idle"
  | "queued"
  | "running"
  | "completed"
  | "failed";

/** The `{ status, progress, total, lastError }` contract from the status route. */
export interface SyncStatusData {
  status: SyncStatusValue;
  progress: number;
  total: number | null;
  lastError: string | null;
}

export type SyncErrorKind = "none" | "rate-limit" | "network";

export interface ClassifiedSyncError {
  kind: SyncErrorKind;
  /** Already-local-formatted retry-at time (rate-limit only); never reformatted. */
  retryAt: string | null;
}

/** Network-class markers the queue / fetch layer can surface in `lastError`. */
const NETWORK_MARKERS = /network|reach|fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i;

/**
 * Decide react-query's `refetchInterval` from the polled status. Poll at
 * `POLL_INTERVAL_MS` while a sync is actively queued/running; return `false`
 * (stop) for idle/completed/failed/unknown so a finished sync stops hammering
 * the status route (D-05, T-24-05-04).
 */
export function syncPollInterval(
  status: SyncStatusValue | undefined
): number | false {
  return status === "queued" || status === "running" ? POLL_INTERVAL_MS : false;
}

/**
 * Classify a sync `lastError` into a UI-safe `{ kind, retryAt }`.
 *
 * - null/empty → `{ kind: "none", retryAt: null }`.
 * - matches the queue's exact `Rate limited, resuming at {time}` message →
 *   `{ kind: "rate-limit", retryAt: <the local time it wrote> }` (extracted
 *   verbatim, never reformatted).
 * - network markers OR any unknown failure → `{ kind: "network", retryAt: null }`
 *   (unknown sync failures are treated as recoverable network-class so the user
 *   always gets an actionable Refresh path).
 *
 * The raw `lastError` string is NEVER returned — only the classified kind and
 * the parsed time cross into the UI, so no server error internals or tokens
 * leak into the DOM (T-24-05-03).
 */
export function classifySyncError(
  lastError: string | null | undefined
): ClassifiedSyncError {
  if (!lastError) return { kind: "none", retryAt: null };
  if (/rate limit/i.test(lastError)) {
    const match = lastError.match(/resuming at (.+)$/);
    return { kind: "rate-limit", retryAt: match ? match[1] : null };
  }
  // Both explicit network markers and any unclassified failure map to network.
  void NETWORK_MARKERS;
  return { kind: "network", retryAt: null };
}

/**
 * Poll the ownership-scoped sync status for `owner`/`name`. Relies on the
 * app-wide QueryClientProvider (never creates a client). `active` gates the
 * query on; the interval self-stops via `syncPollInterval` once the sync ends.
 */
export function useSyncStatus(owner: string, name: string, active: boolean) {
  return useQuery<SyncStatusData>({
    queryKey: ["sync-status", owner, name],
    queryFn: async () => {
      const res = await fetch(
        `/api/sync/repo/${encodeURIComponent(owner)}/${encodeURIComponent(
          name
        )}/status`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      return res.json();
    },
    enabled: active,
    refetchInterval: (query) => syncPollInterval(query.state.data?.status),
    // A hidden tab must not keep hammering the status route.
    refetchIntervalInBackground: false,
  });
}
