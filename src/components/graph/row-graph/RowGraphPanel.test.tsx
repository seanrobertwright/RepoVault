// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { installVirtualizerJsdom } from "@/__tests__/helpers/virtualizer-jsdom";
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

// The drawer/dock content pulls in react-query (useCommitDetail); stub both — the
// content is covered by CommitDetailContent's deps + the e2e. Selection is now a
// CONTROLLED prop, so the panel no longer touches next/navigation. The stubs mark
// which presentation the panel chose (Sheet vs dock) by its container width.
vi.mock("@/components/graph/CommitDrawer", () => ({
  CommitDrawer: ({ sha }: { sha: string | null }) =>
    sha ? <div data-testid="commit-drawer">{sha}</div> : null,
}));
vi.mock("@/components/graph/CommitDetailDock", () => ({
  CommitDetailDock: ({ sha }: { sha: string }) => (
    <div data-testid="commit-detail-dock">{sha}</div>
  ),
}));

import RowGraphPanel from "./RowGraphPanel";

// Give the virtualized list a working jsdom viewport; restore in afterAll so the
// prototype patches don't leak into sibling test files.
let restoreVirtualizer: () => void;
beforeAll(() => {
  restoreVirtualizer = installVirtualizerJsdom();
});
afterAll(() => restoreVirtualizer());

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

// Selection is controlled by the caller; default to a closed, no-op controller.
function panel(
  data: GraphDataDTO,
  overrides: {
    activeSha?: string | null;
    onSelectCommit?: (sha: string) => void;
    onCloseCommit?: () => void;
  } = {}
) {
  return (
    <ThemeProvider>
      <RowGraphPanel
        data={data}
        owner="me"
        repo="repo"
        activeSha={overrides.activeSha ?? null}
        onSelectCommit={overrides.onSelectCommit ?? (() => {})}
        onCloseCommit={overrides.onCloseCommit ?? (() => {})}
      />
    </ThemeProvider>
  );
}

describe("RowGraphPanel", () => {
  it("renders one row per reachable commit for a populated DTO", () => {
    const { container } = render(panel(withGhost()));
    // 2 reachable commits render (ghost hidden by default).
    expect(container.querySelectorAll("[data-sha]").length).toBe(2);
    expect(container.querySelector('[data-sha="ghost"]')).toBeNull();
    // Header count reflects reachable commits.
    expect(screen.getByText("2 commits")).toBeInTheDocument();
  });

  it("reveals the ghost row when Show-rewritten is toggled, and resets off on a fresh mount", () => {
    const { container, unmount } = render(panel(withGhost()));
    expect(container.querySelector('[data-sha="ghost"]')).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /show rewritten history/i })
    );
    expect(container.querySelector('[data-sha="ghost"]')).not.toBeNull();

    // A fresh mount resets the ephemeral lens to hidden (D-08).
    unmount();
    const second = render(panel(withGhost()));
    expect(second.container.querySelector('[data-sha="ghost"]')).toBeNull();
  });

  it("re-tints the gutter in place when the theme changes (GRAPH-11)", () => {
    const { container } = render(panel(withGhost()));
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
    render(panel(dto({ positions: [] })));
    expect(screen.getByText("No commits yet")).toBeInTheDocument();
  });

  // 24-12 — controlled row selection.
  const SHA_A = "a".repeat(40);
  const SHA_B = "b".repeat(40);
  function withShas(): GraphDataDTO {
    return dto({
      positions: [
        { sha: SHA_A, laneIdx: 0, row: 0, unreachable: false },
        { sha: SHA_B, laneIdx: 0, row: 1, unreachable: false },
      ],
      laneCount: 1,
      defaultBranchHeadSha: SHA_A,
      commitMeta: [metaFor(SHA_A), metaFor(SHA_B)],
    });
  }

  it("does not go through the commits again when only the selection changes", () => {
    const data = withShas();
    let reads = 0;
    const [first] = data.commitMeta;
    const { subject } = first;
    Object.defineProperty(first, "subject", {
      get: () => {
        reads += 1;
        return subject;
      },
    });
    const { rerender } = render(panel(data));
    expect(reads).toBeGreaterThan(0);
    reads = 0;

    rerender(panel(data, { activeSha: SHA_B }));

    expect(screen.getByTestId("commit-drawer")).toHaveTextContent(SHA_B);
    expect(reads).toBe(0);
  });

  it("clicking a commit row calls onSelectCommit(sha) (row select)", () => {
    const onSelectCommit = vi.fn();
    const { container } = render(panel(withShas(), { onSelectCommit }));
    fireEvent.click(container.querySelector(`[data-sha="${SHA_A}"]`)!);
    expect(onSelectCommit).toHaveBeenCalledTimes(1);
    expect(onSelectCommit).toHaveBeenCalledWith(SHA_A);
  });

  it("activates a row via Enter key (keyboard parity)", () => {
    const onSelectCommit = vi.fn();
    const { container } = render(panel(withShas(), { onSelectCommit }));
    fireEvent.keyDown(container.querySelector(`[data-sha="${SHA_B}"]`)!, {
      key: "Enter",
    });
    expect(onSelectCommit).toHaveBeenCalledWith(SHA_B);
  });

  it("marks the controlled activeSha row active and leaves others inactive", () => {
    const { container } = render(panel(withShas(), { activeSha: SHA_B }));
    expect(
      container.querySelector(`[data-sha="${SHA_B}"]`)?.getAttribute("data-active")
    ).toBe("true");
    expect(
      container.querySelector(`[data-sha="${SHA_A}"]`)?.getAttribute("data-active")
    ).toBeNull();
  });

  // 24-12 responsive detail: dock on a wide container, Sheet on a narrow one.
  it("uses the slide-in Sheet (not the dock) when the container is narrow", () => {
    // Default viewport is 800px wide (< DOCK_MIN_WIDTH 960).
    const { getByTestId, queryByTestId } = render(
      panel(withShas(), { activeSha: SHA_A })
    );
    expect(getByTestId("commit-drawer").textContent).toContain(SHA_A);
    expect(queryByTestId("commit-detail-dock")).toBeNull();
  });

  it("docks the detail beside the graph when the container is wide", () => {
    const restoreWide = installVirtualizerJsdom(600, 1200);
    try {
      const { getByTestId, queryByTestId } = render(
        panel(withShas(), { activeSha: SHA_A })
      );
      expect(getByTestId("commit-detail-dock").textContent).toContain(SHA_A);
      // The Sheet is suppressed while docked so the detail never shows twice.
      expect(queryByTestId("commit-drawer")).toBeNull();
    } finally {
      restoreWide();
    }
  });
});
