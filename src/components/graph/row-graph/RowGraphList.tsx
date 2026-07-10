"use client";

import { useEffect, useRef } from "react";
import { laneColorFor } from "@/components/graph/theme-colors";
import { CommitRow } from "./CommitRow";
import { RowGraphGutter, hexColor } from "./RowGraphGutter";
import {
  BRANCH_COL_WIDTH,
  gutterWidth,
  type GutterModel,
  type PlacedRowItem,
} from "./row-graph-geometry";

/**
 * The row-per-commit list with an aligned SVG graph gutter (24-11).
 *
 * A sticky column header sits atop a relative container of `totalHeight`; every
 * row item is absolutely positioned at its computed `top` (day separators render
 * the day label; commits render {@link CommitRow}). The {@link RowGraphGutter}
 * overlay is absolutely positioned at `left = BRANCH_COL_WIDTH`, spanning the
 * graph column over the full height. Rows and gutter share the SAME offset model,
 * so DOM rows and the SVG dots/edges stay pixel-aligned. The absolute per-item
 * positioning is deliberately virtualization-shaped for 24-12.
 */

export interface RowGraphListProps {
  placed: PlacedRowItem[];
  totalHeight: number;
  gutterModel: GutterModel;
  /** `--chart-1..5` tint numbers; a change re-tints gutter + branch chips in place. */
  laneColors: number[];
  laneCount: number;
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
  laneCount,
  activeSha = null,
  onSelectCommit,
}: RowGraphListProps) {
  const graphWidth = gutterWidth(laneCount);
  const gridTemplate = `${BRANCH_COL_WIDTH}px ${graphWidth}px minmax(0,1fr) auto`;

  // sha → display lane (from the gutter dots) so a row's branch chip matches its
  // dot color. Reuses the geometry layer's lane swap — no recompute here.
  const laneBySha = new Map(gutterModel.dots.map((d) => [d.sha, d.laneIdx]));

  // Deep-link (DRAWER-06): scroll the `?c=`-selected row into view on change so a
  // shared `?c={sha}` link lands on its commit even when it is far down the list.
  const activeRowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (activeSha && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({ block: "center", behavior: "auto" });
    }
  }, [activeSha]);

  return (
    <div className="relative overflow-auto" data-testid="row-graph-list">
      {/* Sticky column header. */}
      <div
        className="sticky top-0 z-10 grid h-[30px] items-center border-b border-border bg-[var(--background-card)]"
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

      {/* Rows + gutter overlay share the offset model. */}
      <div className="relative" style={{ height: totalHeight }}>
        <div
          className="pointer-events-none absolute top-0 z-[1]"
          style={{ left: BRANCH_COL_WIDTH, width: graphWidth, height: totalHeight }}
        >
          <RowGraphGutter model={gutterModel} laneColors={laneColors} width={graphWidth} />
        </div>

        {placed.map((item, i) => {
          const style: React.CSSProperties = {
            position: "absolute",
            top: item.top,
            left: 0,
            right: 0,
            height: item.height,
          };
          if (item.kind === "daysep") {
            return (
              <div
                key={`sep-${i}`}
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
            <div
              key={item.vm.sha}
              ref={isActive ? activeRowRef : undefined}
              className="absolute z-[2]"
              style={style}
            >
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
  );
}
