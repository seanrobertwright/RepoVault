// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GitHubViewerPane } from "./GitHubViewerPane";
import { ToastProvider } from "@/components/ui/toast";
import type { RepoCardData } from "@/components/dashboard/repo-card";

// next/link passthrough — renders a plain anchor so href assertions are deterministic
// and no App Router context is required in jsdom.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

// The pane's tab-bar effect constructs a ResizeObserver, which jsdom does not
// polyfill (src/__tests__/setup.ts does NOT provide it).
const OriginalResizeObserver = (global as any).ResizeObserver;
const OriginalFetch = global.fetch;

beforeEach(() => {
  (global as any).ResizeObserver = class {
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
  (global as any).ResizeObserver = OriginalResizeObserver;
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

describe("GitHubViewerPane — Graph reachability (GRAPH-01)", () => {
  it("renders a Graph link pointing at the graph route", () => {
    // FollowUserButton (a pane child) calls useQuery — needs a QueryClientProvider.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <GitHubViewerPane repo={repo} onClose={() => {}} />
        </ToastProvider>
      </QueryClientProvider>
    );

    const graphLink = screen.getByRole("link", { name: /graph/i });
    expect(graphLink).toBeInTheDocument();
    expect(graphLink).toHaveAttribute("href", "/octocat/hello-world/graph");
  });
});
