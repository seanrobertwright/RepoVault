"use client";

import * as React from "react";
import {
  computeTooltipPosition,
  type CardBounds,
  type GlobalPoint,
} from "./tooltip-position";

/** Commit-dot tooltip payload (GRAPH-15): subject + author + relative date. */
export interface CommitTooltipPayload {
  kind: "commit";
  subject: string;
  author: string;
  date: string;
}

/** Branch/tag-chip tooltip payload (DRAWER-08): ref name + tip date. */
export interface ChipTooltipPayload {
  kind: "chip";
  ref: string;
  date: string;
}

export type TooltipPayload = CommitTooltipPayload | ChipTooltipPayload;

/** The single tooltip currently shown (or null — only ONE exists at a time, D-16). */
export interface TooltipState {
  global: GlobalPoint;
  cardBounds: CardBounds;
  payload: TooltipPayload;
}

/**
 * Single HTML-overlay tooltip (D-16). Rendered as ONE absolutely-positioned
 * element inside the graph card, positioned from the Pixi hit-event global coords
 * via `computeTooltipPosition` (measures its own size first). Text safety
 * (T-24-06-02): the commit subject / author / ref name are third-party strings
 * rendered ONLY as React text children (auto-escaped) — no raw-HTML sink.
 */
export function GraphTooltip({ tooltip }: { tooltip: TooltipState | null }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ left: number; top: number } | null>(
    null
  );

  React.useLayoutEffect(() => {
    if (!tooltip || !ref.current) {
      setPos(null);
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    setPos(
      computeTooltipPosition(
        tooltip.global,
        { w: rect.width, h: rect.height },
        tooltip.cardBounds
      )
    );
  }, [tooltip]);

  if (!tooltip) return null;

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute z-50 rounded-[var(--radius)] border border-border bg-popover px-3 py-2 shadow-md"
      style={{
        left: pos?.left ?? tooltip.global.x,
        top: pos?.top ?? tooltip.global.y,
        // Hide until measured to avoid a first-paint flash at the wrong spot.
        visibility: pos ? "visible" : "hidden",
      }}
    >
      {tooltip.payload.kind === "commit" ? (
        <>
          <div className="max-w-[280px] truncate text-base font-semibold leading-tight text-foreground">
            {tooltip.payload.subject}
          </div>
          <div className="text-xs text-muted-foreground">
            {tooltip.payload.author}
            {tooltip.payload.author && tooltip.payload.date ? " · " : ""}
            {tooltip.payload.date}
          </div>
        </>
      ) : (
        <>
          <div className="text-xs font-semibold leading-tight text-foreground">
            {tooltip.payload.ref}
          </div>
          <div className="text-xs text-muted-foreground">
            {tooltip.payload.date}
          </div>
        </>
      )}
    </div>
  );
}
