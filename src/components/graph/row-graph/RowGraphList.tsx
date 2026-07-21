"use client";

import { useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { laneColorFor } from "@/components/graph/theme-colors";
import { CommitRow } from "./CommitRow";
import { RowGraphGutter, hexColor } from "./RowGraphGutter";
import {
  BRANCH_COL_WIDTH,
  type GutterModel,
  type PlacedRowItem,
} from "./row-graph-geometry";

/**
 * The row-per-commit list with an aligned SVG graph gutter (24-11), windowed for
 * large repos (24-12, GRAPH-05/14).
 *
 * A static column header sits ABOVE a single scroll container; inside it a
 * relative spacer of `totalHeight` holds the absolutely-positioned rows and the
 * {@link RowGraphGutter} overlay. `@tanstack/react-virtual` renders only the rows
 * in the visible window (+ overscan); the SAME window drives the gutter's
 * `visibleRange`, so only on-screen dots/edges are emitted while lane lines and
 * the full scroll height are preserved. Because the offset model already assigns
 * each item an exact `top`/`height`, the virtualizer's item offsets equal those
 * tops — DOM rows and SVG dots stay pixel-aligned through day separators.
 */

/** Extra px above/below the measured window so edges/dots crossing the boundary
 *  are drawn (and the gutter never shows a gap at the fold). */
const GUTTER_OVERDRAW = 120;

export interface RowGraphListProps {
  placed: PlacedRowItem[];
  totalHeight: number;
  gutterModel: GutterModel;
  /** `--chart-1..5` tint numbers; a change re-tints gutter + branch chips in place. */
  laneColors: number[];
  /** Resolved gutter column width (px) from `computeGutterLayout` (24-13). */
  gutterColWidth: number;
  /** Dot ring radius (px) from `computeGutterLayout`, scaled to the lane pitch. */
  dotRadius: number;
  /** The `?c=`-selected commit sha (24-12), or null. Highlights + scrolls its row. */
  activeSha?: string | null;
  /** Row select (24-12) → open the detail drawer at this sha. */
  onSelectCommit?: (sha: string) => void;
}

export function RowGraphList({
  placed,
  totalHeight,
  gutterModel,
  laneColors,
  gutterColWidth,
  dotRadius,
  activeSha = null,
  onSelectCommit,
}: RowGraphListProps) {
  const gridTemplate = `${BRANCH_COL_WIDTH}px ${gutterColWidth}px minmax(0,1fr) auto`;

  // sha → display lane (from the gutter dots) so a row's branch chip matches its
  // dot color. Reuses the geometry layer's lane swap — no recompute here.
  const laneBySha = useMemo(
    () => new Map(gutterModel.dots.map((d) => [d.sha, d.laneIdx])),
    [gutterModel.dots]
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: placed.length,
    getScrollElement: () => scrollRef.current,
    // Exact sizes from the offset model → virtualizer offsets == item `top`.
    estimateSize: (i) => placed[i].height,
    overscan: 16,
  });

  const virtualItems = virtualizer.getVirtualItems();

  // Visible y-window for the gutter (24-12): first→last rendered item, padded so
  // dots/edges straddling the fold still draw. null until the first measure pass.
  const visibleRange = useMemo(() => {
    if (virtualItems.length === 0) return null;
    return {
      top: virtualItems[0].start - GUTTER_OVERDRAW,
      bottom: virtualItems[virtualItems.length - 1].end + GUTTER_OVERDRAW,
    };
  }, [virtualItems]);

  // Deep-link (DRAWER-06): scroll the `?c=`-selected row to center on change so a
  // shared `?c={sha}` link lands on its commit even when far down a windowed list.
  const activeIndex = useMemo(
    () =>
      activeSha
        ? placed.findIndex((p) => p.kind === "commit" && p.vm.sha === activeSha)
        : -1,
    [placed, activeSha]
  );
  useEffect(() => {
    if (activeIndex >= 0) {
      virtualizer.scrollToIndex(activeIndex, { align: "center" });
    }
    // virtualizer identity is stable across renders; keying on the index is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  return (
    <div data-testid="row-graph-list">
      {/* Static column header (stays put while the list scrolls beneath it). */}
      <div
        className="grid h-[30px] items-center border-b border-border bg-[var(--background-card)]"
        style={{ gridTemplateColumns: gridTemplate }}
      >
        <span className="pl-3.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
          Branch / Tag
        </span>
        <span className="pl-3.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
          Graph
        </span>
        <span className="pl-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
          Commit message
        </span>
        <span aria-hidden="true" />
      </div>

      {/* Single scroll container — the virtualizer's viewport. */}
      <div ref={scrollRef} className="max-h-[600px] overflow-auto">
        {/* Full-height spacer: rows + gutter overlay share this offset model. */}
        <div
          className="relative"
          style={{ height: virtualizer.getTotalSize() }}
        >
          <div
            className="pointer-events-none absolute top-0 z-[1] overflow-hidden"
            style={{ left: BRANCH_COL_WIDTH, width: gutterColWidth, height: totalHeight }}
          >
            <RowGraphGutter
              model={gutterModel}
              laneColors={laneColors}
              width={gutterColWidth}
              dotRadius={dotRadius}
              visibleRange={visibleRange}
            />
          </div>

          {virtualItems.map((vItem) => {
            const item = placed[vItem.index];
            const style: React.CSSProperties = {
              position: "absolute",
              top: vItem.start,
              left: 0,
              right: 0,
              height: item.height,
            };
            if (item.kind === "daysep") {
              return (
                <div
                  key={vItem.key}
                  data-daysep=""
                  className="absolute flex items-center justify-end border-b border-border/40 pr-3.5 font-mono text-[11px] text-muted-foreground"
                  style={style}
                >
                  {item.label}
                </div>
              );
            }
            const laneIdx = laneBySha.get(item.vm.sha) ?? 0;
            const laneColor = hexColor(laneColorFor(laneIdx, laneColors));
            const isActive = item.vm.sha === activeSha;
            return (
              <div key={vItem.key} className="absolute z-[2]" style={style}>
                <CommitRow
                  vm={item.vm}
                  laneColor={laneColor}
                  gridTemplate={gridTemplate}
                  isActive={isActive}
                  onSelect={onSelectCommit}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
