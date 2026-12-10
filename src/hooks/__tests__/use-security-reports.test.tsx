import { describe, it, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSecurityReports } from "../use-security-reports";

const createWrapper = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
};

describe("useSecurityReports", () => {
  it("fetches reports on mount", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ id: "1", repoName: "test/repo", score: 85, grade: "healthy" }],
    });

    const { result } = renderHook(() => useSecurityReports(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(1);
  });

  it.each([
    ["running", 2],
    ["completed", 1],
  ])("with a %s scan, fetches %i time(s) in six seconds", async (status, times) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ id: "1", status }],
      });
      global.fetch = fetchMock;
      const { result, unmount } = renderHook(() => useSecurityReports(), {
        wrapper: createWrapper(),
      });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      await vi.advanceTimersByTimeAsync(6_000);
      expect(fetchMock).toHaveBeenCalledTimes(times);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
