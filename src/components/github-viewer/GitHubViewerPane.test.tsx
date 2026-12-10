// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GitHubViewerPane } from "./GitHubViewerPane";
import { ToastProvider } from "@/components/ui/toast";
import type { RepoCardData } from "@/components/dashboard/repo-card";

// next/link passthrough — renders a plain anchor so href assertions are deterministic
// and no App Router context is required in jsdom.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// The pane's tab-bar effect constructs a ResizeObserver, which jsdom does not
// polyfill (src/__tests__/setup.ts does NOT provide it).
const OriginalResizeObserver = global.ResizeObserver;
const OriginalFetch = global.fetch;

beforeEach(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // Catch-all not-ok fetch: the pane + children fetch on mount; the not-ok path is
  // swallowed by their try/catch, letting the render settle without network.
  global.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 404,
    text: async () => "",
    json: async () => ({}),
  }) as unknown as typeof fetch;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  global.fetch = OriginalFetch;
  global.ResizeObserver = OriginalResizeObserver;
});

const repo: RepoCardData = {
  id: "repo_test_1",
  name: "hello-world",
  owner: "octocat",
  fullName: "octocat/hello-world",
  description: null,
  language: null,
  stargazersCount: 0,
  forksCount: 0,
  source: "star",
  lastActivityAt: null,
  latestRelease: null,
  url: "https://github.com/octocat/hello-world",
};

describe("GitHubViewerPane — switching repos", () => {
  it("ignores late info and star status of the previous repo", async () => {
    let open = () => {};
    const gate = new Promise<void>((resolve) => { open = resolve; });
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const isSlow = url.includes("slow");
      if (isSlow) await gate;
      if (url.includes("/github-info")) {
        return Response.json({
          stargazersCount: isSlow ? 111 : 222, forksCount: 0, openIssuesCount: 0, subscribersCount: 0,
          topics: [], owner: { login: "octocat", avatarUrl: "", htmlUrl: "" },
        });
      }
      if (url.startsWith("/api/github/star?")) return Response.json({ starred: isSlow });
      return Response.json({}, { status: 404 });
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const pane = (name: string) => (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <GitHubViewerPane
            repo={{ ...repo, id: name, name, fullName: `octocat/${name}` }}
            onClose={() => {}}
          />
        </ToastProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(pane("slow"));
    rerender(pane("fast"));
    expect(await screen.findByText("222")).toBeInTheDocument();

    await act(async () => {
      open();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByText("222")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Star" })).toBeInTheDocument();
  });
});

describe("GitHubViewerPane — Graph reachability (GRAPH-01)", () => {
  function renderPane() {
    // FollowUserButton (a pane child) calls useQuery — needs a QueryClientProvider.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <GitHubViewerPane repo={repo} onClose={() => {}} />
        </ToastProvider>
      </QueryClientProvider>
    );
  }

  it("exposes Graph as an INLINE tab, not a link to the standalone route", () => {
    renderPane();
    // A tab button — not a <Link> navigating away to the chrome-less /graph route.
    expect(screen.getByRole("button", { name: /graph/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /graph/i })).toBeNull();
  });

  it("clicking Graph activates the tab and mounts the graph inline (fetches its data)", async () => {
    renderPane();
    const graphTab = screen.getByRole("button", { name: /graph/i });

    fireEvent.click(graphTab);

    // The tab becomes active in place (inline) — no route change.
    expect(graphTab.className).toContain("text-primary");

    // The inline graph mounts and fetches the ownership-scoped DTO endpoint
    // (GraphPaneContent → useGraphData), proving it renders WITHIN the pane.
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/sync/repo/octocat/hello-world/graph"),
        expect.anything()
      )
    );
  });
});
