import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TrendingClient } from "./trending-client";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("window=day&language=Rust"),
  useRouter: () => router,
}));
const router = { push: () => {} };
vi.mock("@/components/trending/trending-filters", () => ({
  TrendingFilters: (props: { timeWindow: string; language: string | null }) => (
    <output>{`${props.timeWindow} ${props.language}`}</output>
  ),
}));
vi.mock("@/components/dnd/draggable-repo-card", () => ({ DraggableRepoCard: () => null }));
vi.mock("@/components/projects/add-to-project-button", () => ({ AddToProjectButton: () => null }));

describe("TrendingClient", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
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

    expect(await screen.findByRole("button", { name: "Starred 5" })).toBeInTheDocument();
    expect(screen.getByText("day Rust")).toBeInTheDocument();
    const trending = requests.filter((r) => r.pathname === "/api/trending");
    expect(trending).toHaveLength(1);
    expect(trending[0].searchParams.get("window")).toBe("day");
    expect(trending[0].searchParams.get("language")).toBe("Rust");
  });
});
