// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGraphSync } from "./use-graph-sync";

const refreshMock = vi.fn();
vi.mock("@/shell/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  Wrapper.displayName = "TestWrapper";
  return Wrapper;
};

/**
 * Route fetch by method + path. `statusValue` is what GET /status returns;
 * `postStatus` is the HTTP status the POST trigger responds with.
 */
function installFetch({
  statusValue = "running",
  graphStalenessMs = 300000,
  postStatus = 202,
}: {
  statusValue?: string;
  graphStalenessMs?: number;
  postStatus?: number;
} = {}) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("/api/settings/sync")) {
      return { ok: true, status: 200, json: async () => ({ graphStalenessMs }) } as Response;
    }
    if (u.endsWith("/status")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: statusValue,
          progress: 5,
          total: 10,
          lastError: null,
        }),
      } as Response;
    }
    // POST /api/sync/repo/<owner>/<name>
    if (init?.method === "POST") {
      return {
        ok: postStatus >= 200 && postStatus < 300,
        status: postStatus,
        json: async () =>
          postStatus === 409
            ? { error: "Sync already in flight", existingJobId: "j1" }
            : { jobId: "j1" },
      } as Response;
    }
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

beforeEach(() => {
  refreshMock.mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("useGraphSync", () => {
  it("with no data: POSTs the force sync and shows the skeleton", async () => {
    const fetchMock = installFetch({ statusValue: "running" });

    const { result } = renderHook(
      () =>
        useGraphSync({ owner: "acme", name: "repo", hasData: false, lastSyncedAt: null }),
      { wrapper: createWrapper() }
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/sync/repo/acme/repo",
        expect.objectContaining({ method: "POST", credentials: "include" })
      )
    );
    expect(result.current.showSkeleton).toBe(true);
  });

  it.each(["completed", "failed"])("drops the skeleton once the sync has %s", async (ended) => {
    installFetch({ statusValue: ended });
    const { result } = renderHook(
      () =>
        useGraphSync({ owner: "acme", name: "repo", hasData: false, lastSyncedAt: null }),
      { wrapper: createWrapper() }
    );

    expect(result.current.showSkeleton).toBe(true);
    await waitFor(() => expect(result.current.showSkeleton).toBe(false));
  });

  it("treats a 409 (already in flight) as success and keeps polling", async () => {
    installFetch({ statusValue: "running", postStatus: 409 });

    const { result } = renderHook(
      () =>
        useGraphSync({ owner: "acme", name: "repo", hasData: false, lastSyncedAt: null }),
      { wrapper: createWrapper() }
    );

    // No throw; the running status drives isSyncing.
    await waitFor(() => expect(result.current.isSyncing).toBe(true));
    expect(result.current.showSkeleton).toBe(true);
  });

  it("refresh() POSTs even when data is fresh (not stale)", async () => {
    const fetchMock = installFetch({ statusValue: "idle" });

    const { result } = renderHook(
      () =>
        useGraphSync({
          owner: "acme",
          name: "repo",
          hasData: true,
          lastSyncedAt: Date.now(), // fresh
        }),
      { wrapper: createWrapper() }
    );

    // Let the settings query resolve (init decision runs, no auto-trigger).
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const postsBefore = fetchMock.mock.calls.filter(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST"
    ).length;
    expect(postsBefore).toBe(0);

    await act(async () => {
      result.current.refresh();
    });

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) =>
            String(c[0]) === "/api/sync/repo/acme/repo" &&
            (c[1] as RequestInit | undefined)?.method === "POST"
        )
      ).toBe(true)
    );
  });

  it("does NOT auto-trigger on mount when staleness is Never (0)", async () => {
    const fetchMock = installFetch({ statusValue: "idle", graphStalenessMs: 0 });

    renderHook(
      () =>
        useGraphSync({
          owner: "acme",
          name: "repo",
          hasData: true,
          lastSyncedAt: Date.now() - 1_000_000_000, // very old
        }),
      { wrapper: createWrapper() }
    );

    // Wait until the settings query has resolved so the init decision has run.
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some((c) => String(c[0]).includes("/api/settings/sync"))
      ).toBe(true)
    );

    const posts = fetchMock.mock.calls.filter(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST"
    );
    expect(posts).toHaveLength(0);
  });
});
