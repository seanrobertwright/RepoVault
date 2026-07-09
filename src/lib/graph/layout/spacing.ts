// Advisory grid → pixel hints for Phase 24's renderer only.
// Keep this file framework-free (no Prisma, no React, no Pixi imports).
//
// The engine NEVER applies these values: persisted CommitLayout.x/y/laneIdx are
// raw integer grid indices, never pixels (D-02). Phase 24 imports LAYOUT_SPACING
// and applies or overrides it. Changing any value here never re-persists layout
// data and never bumps layoutVersion (D-02) — it is not a packing-algorithm
// change. Values are multiples of 4 to stay on the project grid.

export const LAYOUT_SPACING = {
  laneWidth: 24, // horizontal distance between adjacent lane columns (laneIdx → x)
  rowHeight: 32, // vertical distance between adjacent commit rows (row → y)
  nodeRadius: 6, // commit dot radius
  edgeStrokeWidth: 2, // parent → child edge line weight
  laneGutter: 16, // leading/trailing padding before first / after last lane
} as const;
