// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  syncPollInterval,
  classifySyncError,
  useSyncStatus,
  POLL_INTERVAL_MS,
} from "./use-sync-status";

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  Wrapper.displayName = "TestWrapper";
  return Wrapper;
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("syncPollInterval", () => {
  it("polls at POLL_INTERVAL_MS (1500ms) while queued/running", () => {
    expect(POLL_INTERVAL_MS).toBe(1500);
    expect(syncPollInterval("running")).toBe(1500);
    expect(syncPollInterval("queued")).toBe(1500);
  });

  it("stops (false) when idle/completed/failed/undefined", () => {
    expect(syncPollInterval("idle")).toBe(false);
    expect(syncPollInterval("completed")).toBe(false);
    expect(syncPollInterval("failed")).toBe(false);
    expect(syncPollInterval(undefined)).toBe(false);
  });
});

describe("classifySyncError", () => {
  it("extracts the retry-at time from the queue's exact rate-limit message", () => {
    expect(classifySyncError("Rate limited, resuming at 03:45 PM")).toEqual({
      kind: "rate-limit",
      retryAt: "03:45 PM",
    });
  });

  it("classifies a network-marker string as network without leaking raw text", () => {
    const classified = classifySyncError(
      "fetch failed: ENOTFOUND api.github.com"
    );
    expect(classified).toEqual({ kind: "network", retryAt: null });
    expect(classified.retryAt).toBeNull();
  });

  it("treats null/empty as none", () => {
    expect(classifySyncError(null)).toEqual({ kind: "none", retryAt: null });
    expect(classifySyncError("")).toEqual({ kind: "none", retryAt: null });
  });

  it("treats unknown failures as recoverable network-class", () => {
    expect(classifySyncError("some unexpected server explosion")).toEqual({
      kind: "network",
      retryAt: null,
    });
  });
});

describe("useSyncStatus", () => {
  it("polls the status route with credentials:include and exposes the status", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "completed",
        progress: 12,
        total: 12,
        lastError: null,
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const { result } = renderHook(() => useSyncStatus("acme", "repo", true), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sync/repo/acme/repo/status",
      { credentials: "include" }
    );
    expect(result.current.data?.status).toBe("completed");
  });

  it("does not fetch when inactive (enabled:false)", () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    renderHook(() => useSyncStatus("acme", "repo", false), {
      wrapper: createWrapper(),
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
