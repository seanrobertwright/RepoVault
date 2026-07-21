// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  ROW_HEIGHT,
  DAYSEP_HEIGHT,
  GUTTER_LEADING_X,
  GUTTER_LANE_WIDTH,
  DOT_RADIUS,
  MERGE_CORE_RADIUS,
  GUTTER_HARD_MAX,
  META_EST_WIDTH,
  MESSAGE_MIN_WIDTH,
  BRANCH_COL_WIDTH,
  MIN_DOT_RADIUS,
  gutterX,
  gutterWidth,
  computeGutterLayout,
  layoutRowItems,
  buildGutterModel,
} from "./row-graph-geometry";
import { buildRowItems } from "./row-graph-model";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

const NOW = new Date("2026-07-10T12:00:00").getTime();
const dayMs = 86_400_000;

function dto(partial: Partial<GraphDataDTO>): GraphDataDTO {
  return {
    positions: [],
    edges: [],
    laneCount: 0,
    defaultBranchHeadSha: null,
    branches: [],
    tags: [],
    commitMeta: [],
    lastSyncedAt: null,
    aiExplanationsEnabled: false,
    ...partial,
  };
}

function metaFor(shas: string[], committedAt = NOW) {
  return shas.map((sha) => ({
    sha,
    authorLogin: null,
    authorName: "Sean Wright",
    types: null,
    domains: null,
    explanation: null,
    subject: "chore: x",
    description: "",
    committedAt,
  }));
}

function placedFrom(data: GraphDataDTO, defaultLane = 0) {
  const items = buildRowItems(data, { showUnreachable: true, now: NOW });
  const { placed, totalHeight } = layoutRowItems(items);
  const model = buildGutterModel(placed, data, defaultLane);
  return { placed, totalHeight, model };
}

describe("gutter constants + mapping", () => {
  it("exposes the mockup geometry constants", () => {
    expect([ROW_HEIGHT, DAYSEP_HEIGHT, GUTTER_LEADING_X, GUTTER_LANE_WIDTH, DOT_RADIUS, MERGE_CORE_RADIUS]).toEqual(
      [36, 22, 24, 28, 9, 3.4]
    );
  });

  it("maps lane index to x and reports total width", () => {
    expect(gutterX(0)).toBe(24);
    expect(gutterX(2)).toBe(24 + 2 * 28);
    expect(gutterWidth(3)).toBe(24 + 3 * 28);
    // A zero-lane graph still reserves one lane of width (never 0/negative).
    expect(gutterWidth(0)).toBe(24 + 28);
  });
});

describe("computeGutterLayout (24-13 adaptive gutter)", () => {
  const messageRoom = (colWidth: number, availableWidth: number) =>
    availableWidth - BRANCH_COL_WIDTH - colWidth - META_EST_WIDTH;

  it("keeps the natural pitch for a few-lane repo (no compression)", () => {
    const layout = computeGutterLayout(3, 1400);
    expect(layout.laneWidth).toBe(GUTTER_LANE_WIDTH);
    expect(layout.dotRadius).toBe(DOT_RADIUS);
    expect(layout.colWidth).toBe(gutterWidth(3)); // 24 + 3*28
  });

  it("compresses a many-lane repo so the message column always fits (regression)", () => {
    // codeburn-shaped: 44 lanes at the natural 28px pitch would be a ~1256px
    // gutter → horizontal page scroll + a collapsed message column. It must not.
    const availableWidth = 1400;
    const layout = computeGutterLayout(44, availableWidth);

    expect(layout.colWidth).toBeLessThanOrEqual(GUTTER_HARD_MAX);
    expect(layout.colWidth).toBeLessThan(gutterWidth(44)); // actually compressed
    expect(layout.laneWidth).toBeLessThan(GUTTER_LANE_WIDTH);
    expect(layout.dotRadius).toBeGreaterThanOrEqual(MIN_DOT_RADIUS);
    // The message column keeps at least its minimum width → no overflow/collapse.
    expect(messageRoom(layout.colWidth, availableWidth)).toBeGreaterThanOrEqual(
      MESSAGE_MIN_WIDTH
    );
  });

  it("stays within the width budget on a narrow pane (message never starved)", () => {
    const availableWidth = 760; // slide-in pane width
    const layout = computeGutterLayout(44, availableWidth);
    expect(messageRoom(layout.colWidth, availableWidth)).toBeGreaterThanOrEqual(
      MESSAGE_MIN_WIDTH
    );
    expect(layout.dotRadius).toBeGreaterThanOrEqual(MIN_DOT_RADIUS);
  });

  it("applies only the hard cap before the container is measured (width <= 0)", () => {
    // Pre-measure: no width budget, just the hard cap — a reasonable first paint.
    expect(computeGutterLayout(44, 0).colWidth).toBeLessThanOrEqual(GUTTER_HARD_MAX);
    expect(computeGutterLayout(3, 0).colWidth).toBe(gutterWidth(3));
  });
});

describe("layoutRowItems", () => {
  it("assigns cumulative offsets (commit ROW_HEIGHT, daysep DAYSEP_HEIGHT)", () => {
    const data = dto({
      positions: [
        { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
        { sha: "bbb", laneIdx: 0, row: 1, unreachable: false },
      ],
      // Two different days → a separator lands between the two commits.
      commitMeta: metaFor(["aaa"]).concat(metaFor(["bbb"], NOW - 2 * dayMs)),
    });
    const items = buildRowItems(data, { showUnreachable: false, now: NOW });
    const { placed, totalHeight } = layoutRowItems(items);

    expect(placed.map((p) => [p.kind, p.top, p.height])).toEqual([
      ["commit", 0, ROW_HEIGHT],
      ["daysep", ROW_HEIGHT, DAYSEP_HEIGHT],
      ["commit", ROW_HEIGHT + DAYSEP_HEIGHT, ROW_HEIGHT],
    ]);
    expect(totalHeight).toBe(ROW_HEIGHT * 2 + DAYSEP_HEIGHT);
  });
});

describe("buildGutterModel", () => {
  it("places dots at gutterX(lane)/row-center and spans the lane line (linear chain)", () => {
    const data = dto({
      positions: [
        { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
        { sha: "bbb", laneIdx: 0, row: 1, unreachable: false },
      ],
      edges: [{ childSha: "aaa", parentSha: "bbb", parentIndex: 0, fromLane: 0, toLane: 0 }],
      commitMeta: metaFor(["aaa", "bbb"]),
    });
    const { model } = placedFrom(data);

    expect(model.dots).toHaveLength(2);
    expect(model.dots[0]).toMatchObject({ sha: "aaa", x: 24, y: ROW_HEIGHT / 2, laneIdx: 0, merge: false, ghost: false });
    expect(model.dots[1]).toMatchObject({ sha: "bbb", y: ROW_HEIGHT + ROW_HEIGHT / 2 });
    // One lane span covering both dots (x baked at the natural pitch).
    expect(model.laneSpans).toEqual([
      { laneIdx: 0, x: 24, y1: ROW_HEIGHT / 2, y2: ROW_HEIGHT + ROW_HEIGHT / 2 },
    ]);
    // One cubic-bezier edge between the two dot centers.
    expect(model.edges).toHaveLength(1);
    expect(model.edges[0].d).toMatch(/^M24 18 C /);
    expect(model.edges[0].laneIdx).toBe(0);
    expect(model.height).toBe(ROW_HEIGHT * 2);
  });

  it("flags a 2-parent commit as a merge and emits both parent edges", () => {
    const data = dto({
      positions: [
        { sha: "m", laneIdx: 0, row: 0, unreachable: false },
        { sha: "p1", laneIdx: 0, row: 1, unreachable: false },
        { sha: "p2", laneIdx: 1, row: 2, unreachable: false },
      ],
      edges: [
        { childSha: "m", parentSha: "p1", parentIndex: 0, fromLane: 0, toLane: 0 },
        { childSha: "m", parentSha: "p2", parentIndex: 1, fromLane: 0, toLane: 1 },
      ],
      commitMeta: metaFor(["m", "p1", "p2"]),
    });
    const { model } = placedFrom(data);

    const mergeDot = model.dots.find((d) => d.sha === "m");
    expect(mergeDot?.merge).toBe(true);
    expect(model.dots.find((d) => d.sha === "p1")?.merge).toBe(false);
    // The edge to p2 (lane 1) carries the parent display lane for its color.
    const toP2 = model.edges.find((e) => e.d.includes(String(gutterX(1))));
    expect(toP2?.laneIdx).toBe(1);
  });

  it("swaps the default branch to the leftmost lane (GRAPH-08)", () => {
    const data = dto({
      positions: [
        { sha: "def", laneIdx: 2, row: 0, unreachable: false }, // default branch head lane 2
        { sha: "side", laneIdx: 0, row: 1, unreachable: false },
      ],
      commitMeta: metaFor(["def", "side"]),
    });
    // defaultLane = 2 → lane 2 maps to display lane 0, lane 0 maps to display lane 2.
    const { model } = placedFrom(data, 2);

    expect(model.dots.find((d) => d.sha === "def")?.laneIdx).toBe(0);
    expect(model.dots.find((d) => d.sha === "def")?.x).toBe(gutterX(0));
    expect(model.dots.find((d) => d.sha === "side")?.laneIdx).toBe(2);
  });

  it("marks unreachable dots + their edges as ghost and omits edges with missing endpoints", () => {
    const data = dto({
      positions: [
        { sha: "aaa", laneIdx: 0, row: 0, unreachable: false },
        { sha: "ghost", laneIdx: 0, row: 1, unreachable: true },
      ],
      edges: [
        { childSha: "aaa", parentSha: "ghost", parentIndex: 0, fromLane: 0, toLane: 0 },
        // parent "zzz" never placed → edge dropped, no throw.
        { childSha: "ghost", parentSha: "zzz", parentIndex: 0, fromLane: 0, toLane: 0 },
      ],
      commitMeta: metaFor(["aaa", "ghost"]),
    });
    const { model } = placedFrom(data);

    expect(model.dots.find((d) => d.sha === "ghost")?.ghost).toBe(true);
    expect(model.edges).toHaveLength(1);
    expect(model.edges[0].ghost).toBe(true);
  });
});
