"use client";

import { laneColorFor } from "@/components/graph/theme-colors";
import {
  avatarUrlFor,
  isAllowedAvatarUrl,
} from "@/components/graph/scene/avatar-url";
import { DOT_RADIUS, type GutterModel } from "./row-graph-geometry";

/**
 * SVG graph gutter for the row-graph (24-11).
 *
 * Draws — from the pure {@link GutterModel} — a continuous vertical line per lane,
 * a curved bezier edge per parent link, and a ring dot per commit (initials, or a
 * filled inner core for merges). ALL colors are derived from the `laneColors`
 * prop via `laneColorFor`, so a theme change (GRAPH-11) re-renders the SVG in
 * place with no imperative lifecycle — geometry is untouched, only the color map
 * changes. Ghosted (unreachable) edges/dots render dashed + dimmed (D-08/D-09).
 *
 * The gutter is `aria-hidden` decoration; the real, selectable commit text lives
 * in the DOM rows. No third-party string reaches an HTML sink — dot initials come
 * from the bounded `initialsFor` helper and render as an escaped `<text>` child.
 */

/** Convert a Pixi/CSS tint number to a `#rrggbb` string for SVG stroke/fill. */
export function hexColor(n: number): string {
  return "#" + ((n >>> 0) & 0xffffff).toString(16).padStart(6, "0");
}

export interface RowGraphGutterProps {
  model: GutterModel;
  /** `--chart-1..5` tint numbers; a change re-tints the gutter in place. */
  laneColors: number[];
  /** Total gutter width in px (from `computeGutterLayout(...).colWidth`). */
  width: number;
  /**
   * Dot ring radius in px (24-13 adaptive sizing). Comes from
   * `computeGutterLayout(...).dotRadius`; scales down with the lane pitch so a
   * many-lane repo stays legible in a bounded column. Defaults to the natural size.
   */
  dotRadius?: number;
  /**
   * Visible y-window (24-12 virtualization). When set, only dots/edges within
   * (or crossing) `[top, bottom]` are rendered — the SVG keeps its full height so
   * scroll geometry is unchanged, but thousands of off-screen dots/edges are not
   * emitted. `null`/omitted renders everything (SSR / small lists / tests).
   */
  visibleRange?: { top: number; bottom: number } | null;
}

export function RowGraphGutter({
  model,
  laneColors,
  width,
  dotRadius = DOT_RADIUS,
  visibleRange = null,
}: RowGraphGutterProps) {
  // Sizes derived from the (possibly compressed) dot radius so the whole gutter
  // scales together: merge core, avatar clip, initials, and stroke widths.
  const mergeCore = dotRadius * (3.4 / DOT_RADIUS);
  const strokeW = Math.max(1, Math.min(2, dotRadius * 0.28));
  const showInitials = dotRadius >= 6;
  const inner = dotRadius - 1;
  // Lane lines are few (≤ laneCount), so they are never windowed — keeping them
  // whole avoids gaps at the window edges. Dots + edges ARE windowed (the bulk).
  const dots = visibleRange
    ? model.dots.filter(
        (d) => d.y >= visibleRange.top && d.y <= visibleRange.bottom
      )
    : model.dots;
  const edges = visibleRange
    ? model.edges.filter(
        (e) => e.yBottom >= visibleRange.top && e.yTop <= visibleRange.bottom
      )
    : model.edges;

  return (
    <svg
      data-testid="row-graph-gutter"
      className="block"
      width={width}
      height={model.height}
      viewBox={`0 0 ${width} ${model.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Continuous vertical lane lines. */}
      {model.laneSpans.map((span) => (
        <line
          key={`lane-${span.laneIdx}`}
          data-lane={span.laneIdx}
          x1={span.x}
          y1={span.y1}
          x2={span.x}
          y2={span.y2}
          stroke={hexColor(laneColorFor(span.laneIdx, laneColors))}
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      ))}

      {/* Curved parent edges, colored by the parent lane. */}
      {edges.map((edge, i) => (
        <path
          key={`edge-${i}`}
          d={edge.d}
          fill="none"
          stroke={hexColor(laneColorFor(edge.laneIdx, laneColors))}
          strokeWidth={strokeW}
          strokeDasharray={edge.ghost ? "4 3" : undefined}
          opacity={edge.ghost ? 0.4 : 1}
        />
      ))}

      {/* Commit dots: ring + (merge core | author avatar image | initials). */}
      {dots.map((dot) => {
        const color = hexColor(laneColorFor(dot.laneIdx, laneColors));
        // Author-image-in-dot (24-12): only when a login yields an allowlisted
        // avatars.githubusercontent.com URL (T-24-04-01 SSRF guard); initials
        // otherwise. Clipped to a circle just inside the ring. Initials are
        // dropped when the pitch is too compressed for them to be legible.
        const avatarUrl = dot.authorLogin ? avatarUrlFor(dot.authorLogin) : null;
        const showAvatar = !dot.merge && !!avatarUrl && isAllowedAvatarUrl(avatarUrl);
        return (
          <g key={`dot-${dot.sha}`} opacity={dot.ghost ? 0.4 : 1}>
            <circle
              cx={dot.x}
              cy={dot.y}
              r={dotRadius}
              fill="var(--background-card)"
              stroke={color}
              strokeWidth={strokeW}
            />
            {dot.merge ? (
              <circle cx={dot.x} cy={dot.y} r={mergeCore} fill={color} />
            ) : showAvatar ? (
              <>
                <clipPath id={`av-${dot.sha}`}>
                  <circle cx={dot.x} cy={dot.y} r={inner} />
                </clipPath>
                <image
                  href={avatarUrl}
                  x={dot.x - inner}
                  y={dot.y - inner}
                  width={inner * 2}
                  height={inner * 2}
                  clipPath={`url(#av-${dot.sha})`}
                  preserveAspectRatio="xMidYMid slice"
                />
              </>
            ) : showInitials ? (
              <text
                x={dot.x}
                y={dot.y + 2.6}
                textAnchor="middle"
                fontSize={dotRadius * (7.5 / DOT_RADIUS)}
                fontWeight={700}
                fill={color}
                style={{ fontFamily: "ui-monospace, monospace" }}
              >
                {dot.initials}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
