import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { TrendingAnswer } from "@/generated/api-types";
import { TrendingClient } from "./trending-client";

// The star status comes from a second request after the list, which can take over the
// default 1 s on a busy CI runner.
const STAR_STATUS = { timeout: 5_000 };

vi.mock("@/shell/navigation", () => ({
  useSearchParams: () => new URLSearchParams("window=day&language=Rust"),
  useRouter: () => router,
}));
const router = { push: vi.fn() };
vi.mock("@/components/trending/trending-filters", () => ({
  TrendingFilters: (props: { timeWindow: string; language: string | null }) => (
    <output>{`${props.timeWindow} ${props.language}`}</output>
  ),
}));
vi.mock("@/components/dnd/draggable-repo-card", () => ({ DraggableRepoCard: () => null }));
vi.mock("@/components/projects/add-to-project-button", () => ({ AddToProjectButton: () => null }));

const repo = (name: string) => ({
  githubId: name.length, fullName: `octo/${name}`, name, owner: "octo", stargazersCount: 5, forksCount: 0,
  topics: [], url: `https://github.com/octo/${name}`,
});

/** Runs `open` and lets the answers it frees arrive. */
async function release(open: () => void) {
  await act(async () => {
    open();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe("TrendingClient", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    router.push.mockClear();
  });

  it("loads the window and language in the link, then each repo's star status", async () => {
    const requests: URL[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const request = new URL(url, "http://localhost");
      requests.push(request);
      switch (request.pathname) {
        case "/api/trending":
          return Response.json({
            explore: [
              { fullName: "octo/repo", name: "repo", owner: "octo", stargazersCount: 5, forksCount: 0, topics: [], url: "https://github.com/octo/repo" },
            ],
          });
        case "/api/github/status":
          return Response.json({ statuses: { "octo/repo": { starred: true, forked: false } } });
        default:
          return Response.json({});
      }
    });
    render(<TrendingClient />);

    expect(await screen.findByRole("button", { name: "Starred 5" }, STAR_STATUS)).toBeInTheDocument();
    expect(screen.getByText("day Rust")).toBeInTheDocument();
    const trending = requests.filter((r) => r.pathname === "/api/trending");
    expect(trending).toHaveLength(1);
    expect(trending[0].searchParams.get("window")).toBe("day");
    expect(trending[0].searchParams.get("language")).toBe("Rust");
  });

  it("says why the recommendations are ranked without AI", async () => {
    const answer: TrendingAnswer = {
      forYou: [],
      explore: [],
      filters: { timeWindow: "day", language: "Rust", sort: "personalized" },
      meta: {
        source: "fallback",
        refreshedAt: "2026-03-01T09:00:00.000Z",
        aiUnavailable: "AI not configured. Set up a provider in Settings > AI.",
      },
    };
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(url.startsWith("/api/trending") ? answer : {}),
    );
    render(<TrendingClient />);

    expect(await screen.findByText(/Ranked by relevance/)).toHaveTextContent(
      "Ranked by relevance: AI not configured. Set up a provider in Settings > AI.",
    );
  });

  it("ignores a late star status for a list that has changed since", async () => {
    let open = () => {};
    const gate = new Promise<void>((resolve) => { open = resolve; });
    let statusRequests = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.startsWith("/api/trending")) return Response.json({ explore: [repo("a"), repo("bb")] });
      if (!url.startsWith("/api/github/status")) return Response.json({});
      statusRequests += 1;
      const isFirst = statusRequests === 1;
      if (isFirst) await gate;
      return Response.json({ statuses: { "octo/a": { starred: !isFirst, forked: false } } });
    });
    render(<TrendingClient />);

    fireEvent.click((await screen.findAllByRole("button", { name: "Dismiss this repo" }))[1]);
    expect(await screen.findByRole("button", { name: "Starred 5" }, STAR_STATUS)).toBeInTheDocument();

    await release(open);
    expect(screen.getByRole("button", { name: "Starred 5" })).toBeInTheDocument();
  });

  it("does not bring the user back when they leave while it loads", async () => {
    let open = () => {};
    const gate = new Promise<void>((resolve) => { open = resolve; });
    const fetched = vi.fn();
    vi.stubGlobal("fetch", async (url: string) => {
      if (!url.startsWith("/api/trending")) return Response.json({});
      fetched();
      await gate;
      return Response.json({ explore: [] });
    });
    const { unmount } = render(<TrendingClient />);
    await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
    unmount();

    await release(open);
    expect(router.push).not.toHaveBeenCalled();
  });
});
