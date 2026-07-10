import { describe, it, expect } from "vitest";
import { LAYOUT_SPACING } from "@/lib/graph/layout";
import {
  computeVisibleRowWindow,
  selectVisibleIndices,
  laneX,
  rowY,
  bezierControlPoints,
  defaultBranchDisplayLane,
  type RowWindow,
} from "./scene-math";

// Pure, Pixi-free window math for GRAPH-05 virtualization. jsdom has no WebGL, so
// the ≤500 live-object guarantee is asserted here on plain data (RESEARCH Pitfall 5).

describe("computeVisibleRowWindow", () => {
  it("returns 10 visible rows + 20 overscan, clamped at the top", () => {
    // 320px / 32px = 10 visible rows; overscan 20; floor(0/32)-20 clamps to 0.
    expect(computeVisibleRowWindow(0, 320, 32, 20, 5000)).toEqual({
      firstRow: 0,
      lastRow: 30,
    });
  });

  it("clamps firstRow >= 0 and lastRow <= rowCount-1 at the extremes", () => {
    // Scrolled far past the end: lastRow clamps to rowCount-1.
    const win = computeVisibleRowWindow(9_000_000, 9_000_320, 32, 20, 5000);
    expect(win.lastRow).toBe(4999);
    expect(win.firstRow).toBeGreaterThanOrEqual(0);
    // Negative top clamps firstRow to 0.
    expect(computeVisibleRowWindow(-500, 100, 32, 20, 5000).firstRow).toBe(0);
  });

  it("returns an empty window for an empty layout (rowCount 0)", () => {
    const win = computeVisibleRowWindow(0, 320, 32, 20, 0);
    expect(win.lastRow).toBeLessThan(win.firstRow); // nothing selectable
    expect(selectVisibleIndices([], win)).toEqual([]);
  });
});

describe("selectVisibleIndices", () => {
  const positions = Array.from({ length: 5000 }, (_, i) => ({ row: i }));

  it("returns only the indices whose row falls inside the window", () => {
    const win: RowWindow = { firstRow: 2, lastRow: 4 };
    expect(selectVisibleIndices(positions, win)).toEqual([2, 3, 4]);
  });

  it("keeps the visible count bounded for a realistic viewport over 5,000 rows", () => {
    const ROW_HEIGHT = 32;
    const VIEWPORT_PX = 640; // ~20 rows tall
    // Pan a fixed-size viewport across the whole range; count must never blow up.
    for (let top = 0; top <= 5000 * ROW_HEIGHT; top += 5000) {
      const win = computeVisibleRowWindow(top, top + VIEWPORT_PX, ROW_HEIGHT, 20, 5000);
      const count = selectVisibleIndices(positions, win).length;
      expect(count).toBeLessThanOrEqual(500);
    }
  });
});

describe("laneX / rowY grid → pixel mapping", () => {
  const { laneWidth, rowHeight, laneGutter } = LAYOUT_SPACING;
  it("laneX applies laneGutter + laneIdx*laneWidth", () => {
    expect(laneX(0)).toBe(laneGutter); // default branch leftmost = gutter (GRAPH-08)
    expect(laneX(3)).toBe(laneGutter + 3 * laneWidth);
  });
  it("rowY applies row*rowHeight", () => {
    expect(rowY(0)).toBe(0);
    expect(rowY(5)).toBe(5 * rowHeight);
  });
});

describe("bezierControlPoints (vertical-midline control points)", () => {
  it("places both control points on the midline between child and parent y", () => {
    const c = bezierControlPoints(10, 0, 40, 64);
    expect(c).toEqual({ c1x: 10, c1y: 32, c2x: 40, c2y: 32 }); // midY = (0+64)/2
  });
});

describe("defaultBranchDisplayLane (GRAPH-08 leftmost swap)", () => {
  it("swaps lane 0 <-> defaultLane so the default branch renders leftmost", () => {
    const defaultLane = 3;
    expect(defaultBranchDisplayLane(defaultLane, defaultLane)).toBe(0); // default → leftmost
    expect(defaultBranchDisplayLane(0, defaultLane)).toBe(defaultLane); // lane 0 → default's slot
    expect(defaultBranchDisplayLane(2, defaultLane)).toBe(2); // unchanged
    expect(defaultBranchDisplayLane(5, defaultLane)).toBe(5); // unchanged
  });
  it("is identity when the default branch already occupies lane 0", () => {
    expect(defaultBranchDisplayLane(0, 0)).toBe(0);
    expect(defaultBranchDisplayLane(4, 0)).toBe(4);
  });
  it("is a bijection (no two lanes collide) across the lane range", () => {
    const defaultLane = 2;
    const mapped = [0, 1, 2, 3, 4].map((l) => defaultBranchDisplayLane(l, defaultLane));
    expect(new Set(mapped).size).toBe(mapped.length);
  });
});
