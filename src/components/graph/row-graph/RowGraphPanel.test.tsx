// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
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

// 24-12 row-select + `?c=` deep-link uses next/navigation. Hoisted so the mutable
// search string + replace spy are reachable inside the hoisted mock factory.
const nav = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/me/repo/graph",
}));

// The drawer's real content pulls in react-query (useCommitDetail); stub it — its
// behavior is covered by CommitDrawer's own tests + the e2e. We only assert the
// panel drives it via url-state (openCommit → router.replace).
vi.mock("@/components/graph/CommitDrawer", () => ({
  CommitDrawer: () => null,
}));

import RowGraphPanel from "./RowGraphPanel";

// Give the virtualized list a working jsdom viewport; restore in afterAll so the
// prototype patches don't leak into sibling test files.
let restoreVirtualizer: () => void;
beforeAll(() => {
  restoreVirtualizer = installVirtualizerJsdom();
});
afterAll(() => restoreVirtualizer());

afterEach(() => {
  cleanup();
  nav.replace.mockClear();
  nav.search = "";
});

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

  // 24-12 — row selection + `?c=` deep-link. Full-length hex shas so
  // resolveCommitSha's /^[0-9a-f]{7,40}$/ gate accepts the deep-link value.
  const SHA_A = "a".repeat(40);
  const SHA_B = "b".repeat(40);
  function withValidShas(): GraphDataDTO {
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

  it("clicking a commit row writes ?c={sha} via router.replace (row select)", () => {
    const { container } = renderPanel(
      <RowGraphPanel data={withValidShas()} owner="me" repo="repo" />
    );
    fireEvent.click(container.querySelector(`[data-sha="${SHA_A}"]`)!);
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace.mock.calls[0][0]).toContain(`c=${SHA_A}`);
  });

  it("activates a row via Enter key (keyboard parity)", () => {
    const { container } = renderPanel(
      <RowGraphPanel data={withValidShas()} owner="me" repo="repo" />
    );
    fireEvent.keyDown(container.querySelector(`[data-sha="${SHA_B}"]`)!, {
      key: "Enter",
    });
    expect(nav.replace.mock.calls[0][0]).toContain(`c=${SHA_B}`);
  });

  it("deep-link ?c={sha} marks its row active and leaves others inactive", () => {
    nav.search = `c=${SHA_B}`;
    const { container } = renderPanel(
      <RowGraphPanel data={withValidShas()} owner="me" repo="repo" />
    );
    expect(
      container.querySelector(`[data-sha="${SHA_B}"]`)?.getAttribute("data-active")
    ).toBe("true");
    expect(
      container.querySelector(`[data-sha="${SHA_A}"]`)?.getAttribute("data-active")
    ).toBeNull();
  });
});
