// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { installVirtualizerJsdom } from "@/__tests__/helpers/virtualizer-jsdom";
import { buildRowItems } from "./row-graph-model";
import {
  layoutRowItems,
  buildGutterModel,
  gutterX,
  gutterWidth,
  ROW_HEIGHT,
  DOT_RADIUS,
} from "./row-graph-geometry";
import { RowGraphList } from "./RowGraphList";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

let restoreVirtualizer: () => void;
beforeAll(() => {
  restoreVirtualizer = installVirtualizerJsdom();
});
afterAll(() => restoreVirtualizer());
afterEach(() => cleanup());

const NOW = new Date("2026-07-10T12:00:00").getTime();

// Distinct palettes so a laneColors change is observable as a stroke change.
const PALETTE_A = [0x1fd8c4, 0xa78bfa, 0x5aa9e6, 0xff8800, 0x00ff00];
const PALETTE_B = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0x00ffff];

function metaFor(sha: string, partial: Partial<{ subject: string; description: string; types: string | null; committedAt: number; authorName: string; authorLogin: string | null }> = {}) {
  return {
    sha,
    authorLogin: partial.authorLogin ?? null,
    authorName: partial.authorName ?? "Sean Wright",
    types: partial.types ?? null,
    domains: null,
    explanation: null,
    subject: partial.subject ?? "chore: x",
    description: partial.description ?? "",
    committedAt: partial.committedAt ?? NOW,
  };
}

function fixture(): GraphDataDTO {
  return {
    positions: [
      { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
      { sha: "mmm", laneIdx: 0, row: 1, unreachable: false },
      { sha: "bbb", laneIdx: 1, row: 2, unreachable: false },
      { sha: "ghost", laneIdx: 0, row: 3, unreachable: true },
    ],
    edges: [
      { childSha: "mmm", parentSha: "aaa", parentIndex: 0, fromLane: 0, toLane: 0 },
      { childSha: "mmm", parentSha: "bbb", parentIndex: 1, fromLane: 0, toLane: 1 },
    ],
    laneCount: 2,
    defaultBranchHeadSha: "aaa",
    branches: [
      { name: "main", headSha: "aaa", isDefault: true },
      { name: "feature/x", headSha: "bbb", isDefault: false },
    ],
    tags: [{ name: "v1.0", targetSha: "aaa" }],
    commitMeta: [
      metaFor("aaa", {
        subject: "feat(24-11): row graph",
        description: "renders the gutter",
        types: '["feat"]',
        committedAt: NOW - 2 * 60_000,
      }),
      metaFor("mmm", { subject: "Merge PR #29 — graph UI" }),
      metaFor("bbb", { subject: "fix: bug" }),
      metaFor("ghost", { subject: "chore: rewritten" }),
    ],
    lastSyncedAt: null,
    aiExplanationsEnabled: false,
  };
}

function renderList(laneColors: number[], showUnreachable: boolean) {
  const data = fixture();
  const items = buildRowItems(data, { showUnreachable, now: NOW });
  const { placed, totalHeight } = layoutRowItems(items);
  const gutterModel = buildGutterModel(placed, data, 0);
  const utils = render(
    <RowGraphList
      placed={placed}
      totalHeight={totalHeight}
      gutterModel={gutterModel}
      laneColors={laneColors}
      gutterColWidth={gutterWidth(data.laneCount)}
      dotRadius={DOT_RADIUS}
    />
  );
  return { ...utils, gutterModel };
}

describe("RowGraphList", () => {
  it("renders subject, muted scope, grayed description, type badge, avatar, and time", () => {
    const { container } = renderList(PALETTE_A, false);
    // Subject reconstructs type + muted scope + rest as escaped text children.
    expect(container.textContent).toContain("feat(24-11): row graph");
    expect(screen.getByText("(24-11)")).toBeInTheDocument();
    expect(screen.getByText("renders the gutter")).toBeInTheDocument();
    // Type badge (classification) present + theme-independent.
    const badge = container.querySelector('[data-badge="feat"]');
    expect(badge?.textContent).toBe("feat");
    // Avatar initials (also drawn in the gutter dot) + relative time.
    expect(screen.getAllByText("SW").length).toBeGreaterThan(0);
    expect(screen.getByText("2m")).toBeInTheDocument();
  });

  it("renders branch (HEAD/default + feature) and tag chips", () => {
    const { container } = renderList(PALETTE_A, false);
    const branchChips = container.querySelectorAll('[data-chip="branch"]');
    expect(branchChips.length).toBe(2);
    // The default-branch HEAD chip is flagged distinctly.
    expect(container.querySelector('[data-chip="branch"][data-default="true"]')).not.toBeNull();
    // A shape-distinct tag chip renders.
    expect(container.querySelector('[data-chip="tag"]')).not.toBeNull();
    expect(screen.getByText("main")).toBeInTheDocument();
    expect(screen.getByText("feature/x")).toBeInTheDocument();
    expect(screen.getByText("v1.0")).toBeInTheDocument();
  });

  it("renders the author avatar image in the dot when a login yields an allowlisted URL (24-12)", () => {
    const data = fixture();
    data.commitMeta = data.commitMeta.map((m) =>
      m.sha === "aaa" ? { ...m, authorLogin: "octocat" } : m
    );
    const items = buildRowItems(data, { showUnreachable: false, now: NOW });
    const { placed, totalHeight } = layoutRowItems(items);
    const gutterModel = buildGutterModel(placed, data, 0);
    const { container } = render(
      <RowGraphList
        placed={placed}
        totalHeight={totalHeight}
        gutterModel={gutterModel}
        laneColors={PALETTE_A}
        gutterColWidth={gutterWidth(data.laneCount)}
        dotRadius={DOT_RADIUS}
      />
    );
    const img = container.querySelector("image");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("href")).toContain("avatars.githubusercontent.com/octocat");
    // Commits without a login still fall back to gutter initials.
    expect(screen.getAllByText("SW").length).toBeGreaterThan(0);
  });

  it("places a gutter dot at gutterX(lane)/row-center and draws a merge inner-circle", () => {
    const { container } = renderList(PALETTE_A, false);
    const circles = Array.from(container.querySelectorAll("circle"));
    // Ring dot for aaa at lane 0, row 0 center.
    const ring = circles.find(
      (c) => c.getAttribute("cx") === String(gutterX(0)) && c.getAttribute("cy") === String(ROW_HEIGHT / 2)
    );
    expect(ring).toBeDefined();
    expect(ring?.getAttribute("r")).toBe("9");
    // The 2-parent merge commit (mmm) adds a filled inner core (r=3.4).
    const mergeCore = circles.find((c) => c.getAttribute("r") === "3.4");
    expect(mergeCore).toBeDefined();
  });

  it("reveals a dimmed ghost row when unreachable data is supplied", () => {
    const { container } = renderList(PALETTE_A, true);
    const ghost = container.querySelector('[data-sha="ghost"]');
    expect(ghost).not.toBeNull();
    expect(ghost?.getAttribute("data-unreachable")).toBe("true");
    expect(ghost?.className).toContain("opacity-40");
  });

  it("recolors the gutter when a different laneColors prop is passed (GRAPH-11)", () => {
    const first = renderList(PALETTE_A, false);
    const laneLineA = first.container.querySelector('line[data-lane="0"]');
    const strokeA = laneLineA?.getAttribute("stroke");
    cleanup();
    const second = renderList(PALETTE_B, false);
    const laneLineB = second.container.querySelector('line[data-lane="0"]');
    const strokeB = laneLineB?.getAttribute("stroke");
    expect(strokeA).toBe("#1fd8c4");
    expect(strokeB).toBe("#ff0000");
    expect(strokeA).not.toBe(strokeB);
  });
});
