"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserSettings } from "@/generated/api-types";
import { useRouter } from "@/shell/navigation";
import {
  useSyncStatus,
  classifySyncError,
  type SyncErrorKind,
  type SyncStatusValue,
} from "./use-sync-status";

/** Mirrors UserSettings.graphStalenessMs @default (5 min). */
const DEFAULT_STALENESS_MS = 300_000;

export interface UseGraphSyncArgs {
  owner: string;
  name: string;
  /** True when the page loaded with a persisted graph (positions exist). */
  hasData: boolean;
  /** Epoch ms of the last successful sync (SyncState), or null if never synced. */
  lastSyncedAt: number | null;
}

export interface UseGraphSyncResult {
  isSyncing: boolean;
  status: SyncStatusValue | undefined;
  progress: number;
  total: number | null;
  errorKind: SyncErrorKind;
  retryAt: string | null;
  showSkeleton: boolean;
  /** D-07 force path — POSTs a sync regardless of staleness. */
  refresh: () => void;
}

/**
 * SWR staleness controller for the GitGowen graph tab (D-04/D-06/D-07).
 *
 * Every write goes through the EXISTING `POST /api/sync/repo/[owner]/[name]`,
 * whose server-side per-user lock (409), rate-limit queue, and cost cap are the
 * abuse defenses — this controller creates NO new sync/GitHub path (T-24-05-01).
 * A `409` in-flight response is handled by polling, never by re-POSTing.
 *
 * - Reads `graphStalenessMs` from `GET /api/settings/sync` (24-02), honoring the
 *   `0` = "Never" sentinel (no auto-trigger when Never).
 * - On mount (once): if `!hasData` shows the progress skeleton and triggers a
 *   sync; else if the graph is stale, triggers a background sync while leaving
 *   the existing graph rendered (stale-while-revalidate).
 * - When the polled status flips to "completed", refreshes the graph data
 *   exactly once so freshly-synced commits auto-append silently (D-06; safe
 *   because Phase 23 lock-and-append never moves existing positions).
 */
export function useGraphSync({
  owner,
  name,
  hasData,
  lastSyncedAt,
}: UseGraphSyncArgs): UseGraphSyncResult {
  const queryClient = useQueryClient();
  const router = useRouter();
  // The skeleton stands in for a graph that was empty on mount, until a sync ends.
  // A failed sync must drop it too, so the error surface shows.
  const [showSkeleton, setShowSkeleton] = useState(!hasData);

  // 24-02 staleness setting; defaults to 5 min on absence/error.
  const settingsQuery = useQuery<UserSettings>({
    queryKey: ["settings", "sync"],
    queryFn: async () => {
      const res = await fetch("/api/settings/sync", { credentials: "include" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      return res.json();
    },
  });
  const graphStalenessMs =
    settingsQuery.data?.graphStalenessMs ?? DEFAULT_STALENESS_MS;

  // Poll the sync status (self-stops when the sync leaves queued/running).
  const statusQuery = useSyncStatus(owner, name, true);
  const { refetch: refetchStatus } = statusQuery;
  const status = statusQuery.data?.status;
  const progress = statusQuery.data?.progress ?? 0;
  const total = statusQuery.data?.total ?? null;
  const isSyncing = status === "queued" || status === "running";
  if (showSkeleton && (status === "completed" || status === "failed")) {
    setShowSkeleton(false);
  }

  // Error surface: a thrown status fetch → network; otherwise classify lastError.
  const classified = classifySyncError(statusQuery.data?.lastError ?? null);
  const errorKind: SyncErrorKind = statusQuery.isError
    ? "network"
    : classified.kind;
  const retryAt = classified.retryAt;

  const notified = useRef(false);

  // Force / trigger a sync through the ONLY sync endpoint. A 409 (already in
  // flight) is a success — just (re)start polling; never re-POST or fan out.
  const trigger = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/sync/repo/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
        { method: "POST", credentials: "include" }
      );
      if (!res.ok && res.status !== 409) {
        // Leave the error to surface via the status poll; do not throw/hammer.
        return;
      }
    } catch {
      // A network failure to trigger surfaces via the status query error state.
      return;
    }
    // A new run — allow the next completion to fire the auto-append once.
    notified.current = false;
    void refetchStatus();
  }, [owner, name, refetchStatus]);

  // D-04 mount decision, run exactly once. The skeleton path fires immediately;
  // the staleness path waits until the settings query has resolved so the
  // "Never" sentinel is honored before deciding.
  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    if (!hasData) {
      didInit.current = true;
      void trigger();
      return;
    }
    if (!settingsQuery.isFetched) return;
    didInit.current = true;
    // The "Never" sentinel (`graphStalenessMs === 0`) disables the SWR gate.
    // `Date.now()` is read here (at the decision point) rather than during
    // render, so staleness stays deterministic per mount.
    const isStale =
      lastSyncedAt != null &&
      graphStalenessMs !== 0 &&
      Date.now() - lastSyncedAt > graphStalenessMs;
    if (isStale) void trigger();
  }, [
    hasData,
    lastSyncedAt,
    graphStalenessMs,
    settingsQuery.isFetched,
    trigger,
  ]);

  // D-06 silent auto-append: when the polled status completes, refresh the
  // graph data exactly once (guarded by a notified ref like the report poller).
  useEffect(() => {
    if (status === "completed" && !notified.current) {
      notified.current = true;
      void queryClient.invalidateQueries({ queryKey: ["graph", owner, name] });
      router.refresh();
    }
  }, [status, owner, name, queryClient, router]);

  const refresh = useCallback(() => {
    void trigger();
  }, [trigger]);

  return {
    isSyncing,
    status,
    progress,
    total,
    errorKind,
    retryAt,
    showSkeleton,
    refresh,
  };
}
