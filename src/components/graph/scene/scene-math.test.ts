import { describe, it, expect } from "vitest";
import {
  computeVisibleRowWindow,
  selectVisibleIndices,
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
