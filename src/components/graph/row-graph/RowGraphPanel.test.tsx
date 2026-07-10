// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

// useGraphSync fetches settings/status through react-query; stub it to an inert
// idle controller so the panel renders the list surface directly (no network).
vi.mock("@/components/graph/use-graph-sync", () => ({
  useGraphSync: () => ({
    isSyncing: false,
    status: "idle",
    progress: 0,
    total: null,
    errorKind: "none",
    retryAt: null,
    showSkeleton: false,
    refresh: vi.fn(),
  }),
}));

// GRAPH-11: distinct lane palettes per theme so a theme switch is observable as a
// gutter stroke change. laneColorFor stays the real implementation.
vi.mock("@/components/graph/theme-colors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/graph/theme-colors")>();
  return {
    ...actual,
    readLaneColors: () =>
      document.documentElement.dataset.theme === "ares"
        ? [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0x00ffff]
        : [0x1fd8c4, 0xa78bfa, 0x5aa9e6, 0xff8800, 0x00ff00],
  };
});

import RowGraphPanel from "./RowGraphPanel";

afterEach(() => cleanup());

const NOW = Date.now();

function metaFor(sha: string, subject = "chore: x") {
  return {
    sha,
    authorLogin: null,
    authorName: "Sean Wright",
    types: null,
    domains: null,
    explanation: null,
    subject,
    description: "",
    committedAt: NOW,
  };
}

function dto(partial: Partial<GraphDataDTO>): GraphDataDTO {
  return {
    positions: [],
    edges: [],
    laneCount: 1,
    defaultBranchHeadSha: null,
    branches: [],
    tags: [],
    commitMeta: [],
    lastSyncedAt: null,
    aiExplanationsEnabled: false,
    ...partial,
  };
}

function withGhost(): GraphDataDTO {
  return dto({
    positions: [
      { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
      { sha: "bbb", laneIdx: 0, row: 1, unreachable: false },
      { sha: "ghost", laneIdx: 0, row: 2, unreachable: true },
    ],
    laneCount: 1,
    defaultBranchHeadSha: "aaa",
    commitMeta: [metaFor("aaa"), metaFor("bbb"), metaFor("ghost")],
  });
}

function renderPanel(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe("RowGraphPanel", () => {
  it("renders one row per reachable commit for a populated DTO", () => {
    const { container } = renderPanel(
      <RowGraphPanel data={withGhost()} owner="me" repo="repo" />
    );
    // 2 reachable commits render (ghost hidden by default).
    expect(container.querySelectorAll("[data-sha]").length).toBe(2);
    expect(container.querySelector('[data-sha="ghost"]')).toBeNull();
    // Header count reflects reachable commits.
    expect(screen.getByText("2 commits")).toBeInTheDocument();
  });

  it("reveals the ghost row when Show-rewritten is toggled, and resets off on a fresh mount", () => {
    const { container, unmount } = renderPanel(
      <RowGraphPanel data={withGhost()} owner="me" repo="repo" />
    );
    expect(container.querySelector('[data-sha="ghost"]')).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /show rewritten history/i })
    );
    expect(container.querySelector('[data-sha="ghost"]')).not.toBeNull();

    // A fresh mount resets the ephemeral lens to hidden (D-08).
    unmount();
    const second = renderPanel(
      <RowGraphPanel data={withGhost()} owner="me" repo="repo" />
    );
    expect(second.container.querySelector('[data-sha="ghost"]')).toBeNull();
  });

  it("re-tints the gutter in place when the theme changes (GRAPH-11)", () => {
    const { container } = renderPanel(
      <RowGraphPanel data={withGhost()} owner="me" repo="repo" />
    );
    const laneBefore = container
      .querySelector('line[data-lane="0"]')
      ?.getAttribute("stroke");
    expect(laneBefore).toBe("#1fd8c4");

    fireEvent.click(
      screen.getByRole("button", { name: /switch to ares theme/i })
    );

    const laneAfter = container
      .querySelector('line[data-lane="0"]')
      ?.getAttribute("stroke");
    expect(laneAfter).toBe("#ff0000");
    expect(laneAfter).not.toBe(laneBefore);
  });

  it("renders the empty state when the repo has no commits", () => {
    renderPanel(<RowGraphPanel data={dto({ positions: [] })} owner="me" repo="repo" />);
    expect(screen.getByText("No commits yet")).toBeInTheDocument();
  });
});
