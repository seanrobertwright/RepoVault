// The graph's grid in pixels, for the renderer only.
//
// The layout (crates/core/src/layout.rs) stores lanes and rows as grid indices,
// never pixels. Changing a value here changes no stored layout and doesn't need
// a new layout version. Values are multiples of 4 to stay on the project grid.

export const LAYOUT_SPACING = {
  laneWidth: 24, // horizontal distance between adjacent lane columns (laneIdx → x)
  rowHeight: 32, // vertical distance between adjacent commit rows (row → y)
  nodeRadius: 6, // commit dot radius
  edgeStrokeWidth: 2, // parent → child edge line weight
  laneGutter: 16, // leading/trailing padding before first / after last lane
} as const;
