/**
 * Pure, Pixi-free scene geometry for the GitGowen canvas.
 *
 * Everything here is framework-free math so the GRAPH-05 virtualization cap and
 * the GRAPH-08 default-lane swap can be unit-tested without WebGL (RESEARCH
 * Pitfall 5). No `pixi.js` import ever belongs in this file. Task 2 adds the
 * visible-row-window helpers; Task 3 extends it with lane/row pixel mapping,
 * the default-branch display swap, and bezier control points.
 */

/** Inclusive range of grid rows to render, `firstRow..lastRow`. */
export interface RowWindow {
  firstRow: number;
  lastRow: number;
}

/**
 * Compute the inclusive row window visible in the world rect `top..bottom`,
 * padded by `overscan` rows on each side and clamped to `[0, rowCount-1]`.
 * Returns an empty window (`lastRow < firstRow`) when `rowCount <= 0`.
 *
 * This is the core of GRAPH-05: the window size is a function of the (fixed)
 * viewport height, NOT the total commit count, so the selected slice — and thus
 * the live Pixi object count — stays bounded no matter how large the repo is.
 */
export function computeVisibleRowWindow(
  top: number,
  bottom: number,
  rowHeight: number,
  overscan: number,
  rowCount: number
): RowWindow {
  if (rowCount <= 0) return { firstRow: 0, lastRow: -1 };
  const firstRow = Math.max(0, Math.floor(top / rowHeight) - overscan);
  const lastRow = Math.min(rowCount - 1, Math.floor(bottom / rowHeight) + overscan);
  return { firstRow, lastRow };
}

/**
 * Return the indices of `positions` whose `row` falls inside `win`
 * (inclusive). Indices are stable offsets into the caller's array so a pool can
 * bind index → display object.
 */
export function selectVisibleIndices(
  positions: { row: number }[],
  win: RowWindow
): number[] {
  const out: number[] = [];
  for (let i = 0; i < positions.length; i++) {
    const r = positions[i].row;
    if (r >= win.firstRow && r <= win.lastRow) out.push(i);
  }
  return out;
}
