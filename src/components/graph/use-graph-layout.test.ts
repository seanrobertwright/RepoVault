import { describe, it, expect } from "vitest";
import { LAYOUT_SPACING, type Position, type Edge } from "@/lib/graph/layout";
import { computeGraphLayout } from "./use-graph-layout";

// Pure grid→pixel seam over the Phase 23 layout output. WebGL/canvas behaviour is
// Playwright-only (jsdom has no WebGL, RESEARCH Pitfall 5); this stays pure logic.
const { laneWidth, rowHeight, laneGutter } = LAYOUT_SPACING;

const positions: Position[] = [
  { sha: "a", laneIdx: 0, row: 0, unreachable: false },
  { sha: "b", laneIdx: 1, row: 1, unreachable: false },
  { sha: "c", laneIdx: 0, row: 2, unreachable: true },
];
const edges: Edge[] = [
  { childSha: "a", parentSha: "b", parentIndex: 0, fromLane: 0, toLane: 1 },
  // parent "zzz" was never laid out → this edge must be omitted, not thrown.
  { childSha: "b", parentSha: "zzz", parentIndex: 0, fromLane: 1, toLane: 0 },
];
const result = { positions, edges, laneCount: 2 };

describe("computeGraphLayout grid→pixel transform", () => {
  it("maps laneIdx/row to pixels via imported LAYOUT_SPACING (no hardcoded copies)", () => {
    const { nodes } = computeGraphLayout(result);
    const a = nodes.find((n) => n.sha === "a")!;
    const b = nodes.find((n) => n.sha === "b")!;
    expect(a.x).toBe(laneGutter + 0 * laneWidth); // 16
    expect(a.y).toBe(0 * rowHeight); // 0
    expect(b.x).toBe(laneGutter + 1 * laneWidth); // 40
    expect(b.y).toBe(1 * rowHeight); // 32
  });

  it("preserves the Position.unreachable flag on node outputs (D-08…D-10)", () => {
    const { nodes } = computeGraphLayout(result);
    expect(nodes.find((n) => n.sha === "c")!.unreachable).toBe(true);
    expect(nodes.find((n) => n.sha === "a")!.unreachable).toBe(false);
  });

  it("sizes the world: worldWidth = laneGutter*2 + laneCount*laneWidth, worldHeight = rowCount*rowHeight", () => {
    const { worldWidth, worldHeight } = computeGraphLayout(result);
    expect(worldWidth).toBe(laneGutter * 2 + 2 * laneWidth); // 80
    expect(worldHeight).toBe(3 * rowHeight); // rowCount=3 → 96
  });

  it("resolves edge endpoints by joining shas through a positions map", () => {
    const { edges: resolved } = computeGraphLayout(result);
    expect(resolved).toHaveLength(1); // b→zzz omitted
    const e = resolved[0];
    expect(e.childSha).toBe("a");
    expect(e.parentSha).toBe("b");
    expect(e.x1).toBe(laneGutter + 0 * laneWidth); // child a lane 0 → 16
    expect(e.y1).toBe(0 * rowHeight); // 0
    expect(e.x2).toBe(laneGutter + 1 * laneWidth); // parent b lane 1 → 40
    expect(e.y2).toBe(1 * rowHeight); // 32
  });

  it("does not throw on an empty layout", () => {
    const empty = computeGraphLayout({ positions: [], edges: [], laneCount: 0 });
    expect(empty.nodes).toEqual([]);
    expect(empty.edges).toEqual([]);
    expect(empty.worldWidth).toBe(laneGutter * 2);
    expect(empty.worldHeight).toBe(0);
  });
});
