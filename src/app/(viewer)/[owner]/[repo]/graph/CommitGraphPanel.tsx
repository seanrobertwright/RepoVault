"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Network } from "lucide-react";
import {
  Application,
  Container,
  type FederatedPointerEvent,
  Graphics,
  Sprite,
} from "pixi.js";
import { Viewport } from "pixi-viewport";
import { useGraphLayout } from "@/components/graph/use-graph-layout";
import { usePixiApp } from "@/components/graph/use-pixi-app";
import { useTheme } from "@/components/providers/theme-provider";
import {
  laneColorFor,
  readLaneColors,
  readThemeColor,
} from "@/components/graph/theme-colors";
import { createDotPool, placeDot, type DotPool } from "@/components/graph/scene/dots";
import { renderEdges } from "@/components/graph/scene/edges";
import {
  createChipPool,
  renderBranchChip,
  renderTagChip,
  type ChipObject,
} from "@/components/graph/scene/chips";
import { createAvatarLayer, AVATAR_RADIUS } from "@/components/graph/scene/avatars";
import {
  createBadgePool,
  renderTypeBadge,
} from "@/components/graph/scene/badges";
import {
  primaryType,
  typedCommitCount,
} from "@/components/graph/scene/badge-palette";
import {
  computeVisibleRowWindow,
  defaultBranchDisplayLane,
  laneX,
  rowY,
  visiblePrimitivesForScale,
  type RowWindow,
} from "@/components/graph/scene/scene-math";
import {
  attachViewportCull,
  type CullPool,
} from "@/components/graph/use-viewport-cull";
import { useGraphSync } from "@/components/graph/use-graph-sync";
import { useCommitUrlState } from "@/components/graph/use-commit-url-state";
import { CommitDrawer } from "@/components/graph/CommitDrawer";
import {
  deriveParents,
  parseClassification,
} from "@/components/graph/commit-drawer-data";
import {
  GraphTooltip,
  type TooltipState,
} from "@/components/graph/GraphTooltip";
import { GraphToolbar } from "@/components/graph/GraphToolbar";
import {
  GraphProgressSkeleton,
  GraphEmptyState,
  GraphRateLimitState,
  GraphNetworkErrorState,
} from "@/components/graph/graph-states";
import { LAYOUT_SPACING, type Position } from "@/lib/graph/layout";
import type { GraphCommitMetaDTO, GraphDataDTO } from "./graph-data";

/**
 * GitGowen commit graph scene (GRAPH-03/05/06/07/08/09/10/11/14).
 *
 * On top of the 24-03 lane-colored pooled dots + curved strokes + ≤500 row-window
 * cull, this decorates the scene with the human-legible layer:
 *  - lane-colored branch chips + shape-distinct tag chips (GRAPH-06/07),
 *  - deduped lazy author avatars with initials fallback (GRAPH-09),
 *  - fixed 11-type inline classification badges (GRAPH-10),
 *  - semantic-zoom fade bands (D-17) that fade avatars+badges then chips so total
 *    live objects stay ≤500 at 2,000+ commits (GRAPH-14),
 *  - and a `showUnreachable` capability that reveals ghosted (alpha 0.35 + dashed)
 *    rewritten-history commits (default hidden; the 24-05 toolbar drives it, D-08/09/10).
 *
 * Every decoration layer is a pooled container gated per zoom band by the
 * pixi-viewport `zoomed` handler; decorations render ONLY for the current
 * visible-row window (same 24-03 seam as the dots), so they never exceed the row
 * window. Ref labels are sanitized Pixi text (never a DOM sink, T-24-04-02).
 */
const OVERSCAN_ROWS = 20;
/** Horizontal offset for the type badge in the right-of-lanes decoration column. */
const BADGE_COL_GAP = 44;

interface ChipColors {
  foreground: number;
  muted: number;
  border: number;
  mutedForeground: number;
}

function readChipColors(): ChipColors {
  return {
    foreground: readThemeColor("--foreground"),
    muted: readThemeColor("--muted"),
    border: readThemeColor("--border"),
    mutedForeground: readThemeColor("--muted-foreground"),
  };
}

/** Compact relative date for the commit-dot tooltip (GRAPH-15). */
function relativeTime(epochMs: number | undefined): string {
  if (!epochMs) return "";
  const diff = Date.now() - epochMs;
  const sec = Math.round(diff / 1000);
  const min = Math.round(sec / 60);
  const hr = Math.round(min / 60);
  const day = Math.round(hr / 24);
  if (sec < 60) return "just now";
  if (min < 60) return `${min}m ago`;
  if (hr < 24) return `${hr}h ago`;
  if (day < 30) return `${day}d ago`;
  return new Date(epochMs).toLocaleDateString();
}

/** Absolute tip date for a ref chip tooltip (DRAWER-08). */
function tipDate(epochMs: number | undefined): string {
  return epochMs ? new Date(epochMs).toLocaleDateString() : "";
}

export default function CommitGraphPanel({
  data,
  owner,
  repo,
}: {
  data: GraphDataDTO;
  owner: string;
  repo: string;
}) {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();

  // D-08 ephemeral toggle: a fresh `useState(false)` on every mount means the
  // "Show rewritten history" lens resets to hidden every visit (never persisted
  // to URL/storage). This local boolean IS 24-04's scene unreachable-visibility
  // prop — the scene effects below read `showUnreachable` verbatim.
  const [showRewritten, setShowRewritten] = useState(false);
  const showUnreachable = showRewritten;

  // GRAPH-15 / DRAWER-08: the single active hover tooltip (only ONE at a time,
  // D-16). Set by the scene's dot/chip pointerover handlers, cleared on pointerout.
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  // DRAWER-06: validated `?c={sha}` deep-link URL state. `activeSha` is always a
  // full sha resolved from the user-scoped positions (or null) — the raw param
  // never escapes `resolveCommitSha`. Dot taps call `openCommit(pos.sha)`.
  const { activeSha, openCommit, closeCommit } = useCommitUrlState(
    data.positions
  );
  // Ref so the scene effect can call the latest `openCommit` without re-running
  // (the effect must not remount the Pixi scene when the router callback changes).
  const openCommitRef = useRef(openCommit);
  useEffect(() => {
    openCommitRef.current = openCommit;
  }, [openCommit]);

  // D-04/D-06/D-07 sync + staleness controller. `hasData` is derived from the
  // RSC-provided positions; `lastSyncedAt` rides the DTO (SyncState timestamp).
  const hasData = data.positions.length > 0;
  const {
    isSyncing,
    progress,
    errorKind,
    retryAt,
    showSkeleton,
    refresh,
  } = useGraphSync({
    owner,
    name: repo,
    hasData,
    lastSyncedAt: data.lastSyncedAt,
  });

  // Derived pixel world dimensions sized to the Phase 23 layout.
  const layout = useGraphLayout(data);
  const { worldWidth, worldHeight } = layout;

  const [viewport, setViewport] = useState<Viewport | null>(null);

  // Default-branch head sha → its raw lane, which the display swap maps to lane 0
  // (GRAPH-08). Falls back to lane 0 (identity swap) when no default is marked.
  const defaultLane = useMemo(() => {
    const sha = data.defaultBranchHeadSha;
    if (!sha) return 0;
    const p = data.positions.find((q) => q.sha === sha);
    return p ? p.laneIdx : 0;
  }, [data.defaultBranchHeadSha, data.positions]);

  // The commits the dots + decorations render over. When showUnreachable is off
  // (default), ghosts are filtered before culling (D-08); when on, they are
  // included and drawn at alpha 0.35 (placeDot already applies the ghost alpha).
  const renderable = useMemo(
    () =>
      showUnreachable
        ? data.positions
        : data.positions.filter((p) => !p.unreachable),
    [data.positions, showUnreachable]
  );

  // sha → Position for edge + ref-chip endpoint joins.
  const positionsBySha = useMemo(() => {
    const m = new Map<string, Position>();
    for (const p of data.positions) m.set(p.sha, p);
    return m;
  }, [data.positions]);

  // sha → per-commit author/classification metadata for avatars + badges.
  const metaBySha = useMemo(() => {
    const m = new Map<string, GraphCommitMetaDTO>();
    for (const c of data.commitMeta) m.set(c.sha, c);
    return m;
  }, [data.commitMeta]);

  // Total grid rows (over ALL positions) — the window maps world y → rows
  // independent of the reachability filter.
  const rowCount = useMemo(
    () => data.positions.reduce((m, p) => Math.max(m, p.row + 1), 0),
    [data.positions]
  );

  // Live-scene handles read by the theme re-tint effect (in-place, no remount).
  const appRefHolder = useRef<Application | null>(null);
  const dotPoolRef = useRef<DotPool | null>(null);
  const edgesGfxRef = useRef<Graphics | null>(null);
  const liveDotsRef = useRef<Map<number, Sprite>>(new Map());
  const laneColorsRef = useRef<number[]>([]);
  const chipColorsRef = useRef<ChipColors>({
    foreground: 0xffffff,
    muted: 0x808080,
    border: 0x808080,
    mutedForeground: 0xffffff,
  });
  // Re-draw the decoration layers at the current window + colors (used by the
  // theme re-tint effect, which changes colors without moving the viewport).
  const redecorateRef = useRef<(() => void) | null>(null);

  const handleReady = useCallback(
    (app: Application) => {
      appRefHolder.current = app;
      const viewport = new Viewport({
        screenWidth: app.screen.width,
        screenHeight: app.screen.height,
        worldWidth,
        worldHeight,
        events: app.renderer.events, // v8: pass the renderer EventSystem
      });
      app.stage.addChild(viewport);
      // GRAPH-04 pan/zoom with the D-17 clamp contract (0.05–4).
      viewport
        .drag()
        .pinch()
        .wheel()
        .decelerate()
        .clampZoom({ minScale: 0.05, maxScale: 4 });

      // e2e hooks: expose the live scale/center on the host so the leak/pan/zoom
      // gate can assert changes without reaching into WebGL internals.
      const host = canvasHostRef.current;
      const writeScale = () =>
        host?.setAttribute("data-graph-scale", String(viewport.scale.x));
      const writeCenter = () =>
        host?.setAttribute(
          "data-graph-center",
          `${viewport.center.x.toFixed(2)},${viewport.center.y.toFixed(2)}`
        );
      viewport.on("zoomed", writeScale);
      viewport.on("moved", writeCenter);
      writeScale();
      writeCenter();

      setViewport(viewport);
    },
    [worldWidth, worldHeight]
  );

  usePixiApp(canvasHostRef, handleReady);

  // Build the scene (edges under dots, decorations over dots) + wire the cull
  // loop + semantic-zoom bands. Rebuilds only when the viewport instance or the
  // layout data changes — never re-runs the mount (no WebGL context churn).
  useEffect(() => {
    const app = appRefHolder.current;
    if (!viewport || !app) return;

    const laneColors = readLaneColors();
    laneColorsRef.current = laneColors;
    chipColorsRef.current = readChipColors();

    // Edges: one Graphics object under the dots.
    const edgesGfx = new Graphics();
    viewport.addChild(edgesGfx);
    renderEdges(edgesGfx, data.edges, positionsBySha, defaultLane, laneColors, showUnreachable);
    edgesGfxRef.current = edgesGfx;

    // Dots: pooled sprites acquired/released by the row-window cull (GRAPH-05).
    const pool = createDotPool(app, { radius: LAYOUT_SPACING.nodeRadius });
    viewport.addChild(pool.container);
    dotPoolRef.current = pool;

    // Decoration layers (over the dots), each a pooled container gated per band.
    const chipPool = createChipPool();
    const avatarLayer = createAvatarLayer();
    const badgePool = createBadgePool();
    viewport.addChild(avatarLayer.container);
    viewport.addChild(badgePool.container);
    viewport.addChild(chipPool.container);

    const liveDots = liveDotsRef.current;
    liveDots.clear();

    // Track which pooled sprites already have their tap handler attached so the
    // per-window re-acquire never stacks duplicate listeners (DRAWER-01/06).
    const wiredDots = new WeakSet<Sprite>();
    // Same for chip containers (DRAWER-08 hover tooltip). The live tip payload is
    // stashed on the container each render; the handler reads it fresh.
    const wiredChips = new WeakSet<Container>();
    const wireChipHover = (
      chip: ChipObject,
      ref: string,
      dateMs: number | undefined
    ) => {
      (chip.container as unknown as { __tip?: { ref: string; date: string } }).__tip =
        { ref, date: tipDate(dateMs) };
      chip.container.cursor = "pointer";
      if (wiredChips.has(chip.container)) return;
      wiredChips.add(chip.container);
      chip.container.on("pointerover", (e: FederatedPointerEvent) => {
        const tip = (chip.container as unknown as {
          __tip?: { ref: string; date: string };
        }).__tip;
        const host = canvasHostRef.current;
        if (!tip || !host) return;
        setTooltip({
          global: { x: e.global.x, y: e.global.y },
          cardBounds: {
            left: 0,
            top: 0,
            right: host.clientWidth,
            bottom: host.clientHeight,
          },
          payload: { kind: "chip", ref: tip.ref, date: tip.date },
        });
      });
      chip.container.on("pointerout", () => setTooltip(null));
    };

    const cullPool: CullPool = {
      acquire(index) {
        let sprite = liveDots.get(index);
        if (!sprite) {
          sprite = pool.acquire();
          liveDots.set(index, sprite);
        }
        const pos = renderable[index];
        placeDot(sprite, pos, defaultLane, laneColorsRef.current);
        sprite.cursor = "pointer";
        // Carry the current sha on the sprite; the tap handler reads it live so
        // a reused pool slot always opens the commit it currently renders.
        (sprite as unknown as { __sha?: string }).__sha = pos.sha;
        if (!wiredDots.has(sprite)) {
          wiredDots.add(sprite);
          sprite.on("pointertap", () => {
            const sha = (sprite as unknown as { __sha?: string }).__sha;
            if (sha) openCommitRef.current(sha);
          });
          // GRAPH-15 commit-dot hover tooltip: subject + author + relative date.
          sprite.on("pointerover", (e: FederatedPointerEvent) => {
            const sha = (sprite as unknown as { __sha?: string }).__sha;
            const host = canvasHostRef.current;
            if (!sha || !host) return;
            const meta = metaBySha.get(sha);
            setTooltip({
              global: { x: e.global.x, y: e.global.y },
              cardBounds: {
                left: 0,
                top: 0,
                right: host.clientWidth,
                bottom: host.clientHeight,
              },
              payload: {
                kind: "commit",
                subject: meta?.subject ?? sha.slice(0, 7),
                author: meta?.authorName ?? "",
                date: relativeTime(meta?.committedAt),
              },
            });
          });
          sprite.on("pointerout", () => setTooltip(null));
        }
      },
      release(index) {
        const sprite = liveDots.get(index);
        if (sprite) {
          pool.release(sprite);
          liveDots.delete(index);
        }
      },
      liveCount: () => liveDots.size,
    };

    const detachCull = attachViewportCull(viewport, renderable, {
      pool: cullPool,
      rowHeight: LAYOUT_SPACING.rowHeight,
      overscan: OVERSCAN_ROWS,
    });

    // Decoration column starts just past the last lane so avatars/badges align.
    const decoBaseX = laneX(data.laneCount);

    // Badge-visibility diagnostic (GRAPH-10): report, once per scene mount, how
    // many commits carry a usable classification type. `0` ⇒ the DTO's `types`
    // are empty/null so badges are correctly hidden (a data cause, not a render
    // bug); `> 0` while no badge appears ⇒ a genuine render/position defect. Reads
    // only integer counts of the viewer's own authorized commits (T-24-10-02).
    canvasHostRef.current?.setAttribute(
      "data-graph-typed-commits",
      String(typedCommitCount(data.commitMeta))
    );

    // Render the pooled decorations for one visible-row window. Called on window
    // change (pan/zoom) and on theme change; releaseAll + re-render reuses the
    // pooled objects (no per-frame Pixi object creation, RESEARCH Pitfall 3).
    const renderDecorations = (win: RowWindow) => {
      chipPool.releaseAll();
      avatarLayer.releaseAll();
      badgePool.releaseAll();
      const laneCols = laneColorsRef.current;
      const chipCols = chipColorsRef.current;
      let badgeCount = 0;

      // Avatars + badges per visible commit (same set the dots render).
      for (const pos of renderable) {
        if (pos.row < win.firstRow || pos.row > win.lastRow) continue;
        const y = rowY(pos.row);
        const displayLane = defaultBranchDisplayLane(pos.laneIdx, defaultLane);
        const laneColor = laneColorFor(displayLane, laneCols);
        const meta = metaBySha.get(pos.sha);
        const ghost = pos.unreachable;

        const av = avatarLayer.acquire();
        avatarLayer.render(av, decoBaseX + AVATAR_RADIUS, y, {
          authorLogin: meta?.authorLogin ?? null,
          authorName: meta?.authorName ?? "",
          laneColor,
          ghost,
        });

        const type = primaryType(meta?.types ?? "");
        if (type) {
          const badge = badgePool.acquire();
          renderTypeBadge(badge, decoBaseX + BADGE_COL_GAP, y, type, ghost);
          badgeCount++;
        }
      }

      // Branch chips: float adjacent to the branch HEAD dot in its lane (GRAPH-06).
      for (const b of data.branches) {
        const pos = positionsBySha.get(b.headSha);
        if (!pos) continue;
        if (pos.unreachable && !showUnreachable) continue;
        if (pos.row < win.firstRow || pos.row > win.lastRow) continue;
        const displayLane = defaultBranchDisplayLane(pos.laneIdx, defaultLane);
        const chip = chipPool.acquire();
        renderBranchChip(
          chip,
          laneX(displayLane),
          rowY(pos.row),
          b.name,
          { laneColor: laneColorFor(displayLane, laneCols), foreground: chipCols.foreground },
          pos.unreachable
        );
        wireChipHover(chip, b.name, metaBySha.get(b.headSha)?.committedAt);
      }

      // Tag chips: shape-distinct (pointed notch), muted family (GRAPH-07 / D-14).
      for (const t of data.tags) {
        const pos = positionsBySha.get(t.targetSha);
        if (!pos) continue;
        if (pos.unreachable && !showUnreachable) continue;
        if (pos.row < win.firstRow || pos.row > win.lastRow) continue;
        const displayLane = defaultBranchDisplayLane(pos.laneIdx, defaultLane);
        const chip = chipPool.acquire();
        renderTagChip(
          chip,
          laneX(displayLane),
          rowY(pos.row),
          t.name,
          {
            muted: chipCols.muted,
            border: chipCols.border,
            mutedForeground: chipCols.mutedForeground,
          },
          pos.unreachable
        );
        wireChipHover(chip, t.name, metaBySha.get(t.targetSha)?.committedAt);
      }

      // Badges actually drawn in this visible-row window (GRAPH-10 diagnostic):
      // compared against data-graph-typed-commits, UAT can tell a data cause
      // (0 typed commits) apart from a render defect (typed > 0 but badges 0).
      canvasHostRef.current?.setAttribute(
        "data-graph-badges",
        String(badgeCount)
      );
    };

    // Semantic-zoom bands (D-17 / GRAPH-14): fade whole decoration containers by
    // toggling visible/alpha — NOT per-frame recreation. Below the bands
    // avatars+badges then chips fade out, dropping live objects toward dots+strokes.
    const applyZoomVisibility = (scale: number) => {
      const o = visiblePrimitivesForScale(scale);
      chipPool.container.alpha = o.chips;
      chipPool.container.visible = o.chips > 0;
      avatarLayer.container.alpha = o.avatars;
      avatarLayer.container.visible = o.avatars > 0;
      badgePool.container.alpha = o.badges;
      badgePool.container.visible = o.badges > 0;
    };

    const currentWindow = (): RowWindow =>
      computeVisibleRowWindow(
        viewport.top,
        viewport.bottom,
        LAYOUT_SPACING.rowHeight,
        OVERSCAN_ROWS,
        rowCount
      );

    // Only re-render decorations when the visible window actually changes (a pan
    // within the same rows is a no-op for decorations).
    let lastWin: RowWindow = { firstRow: 0, lastRow: -1 };
    const onMoved = () => {
      const win = currentWindow();
      if (win.firstRow !== lastWin.firstRow || win.lastRow !== lastWin.lastRow) {
        lastWin = win;
        renderDecorations(win);
      }
    };
    const onZoomed = () => {
      onMoved();
      applyZoomVisibility(viewport.scale.x);
    };
    viewport.on("moved", onMoved);
    viewport.on("zoomed", onZoomed);

    // Initial paint + let the theme effect force a redraw at the current window.
    lastWin = currentWindow();
    renderDecorations(lastWin);
    applyZoomVisibility(viewport.scale.x);
    redecorateRef.current = () => {
      renderDecorations(currentWindow());
      applyZoomVisibility(viewport.scale.x);
    };

    return () => {
      viewport.off("moved", onMoved);
      viewport.off("zoomed", onZoomed);
      redecorateRef.current = null;
      detachCull();
      liveDots.clear();
      for (const layer of [edgesGfx, pool, chipPool, avatarLayer, badgePool]) {
        try {
          layer.destroy();
        } catch {
          /* already torn down by the app.destroy in usePixiApp */
        }
      }
      edgesGfxRef.current = null;
      dotPoolRef.current = null;
    };
  }, [
    viewport,
    data.edges,
    data.branches,
    data.tags,
    data.laneCount,
    renderable,
    positionsBySha,
    metaBySha,
    data.commitMeta,
    defaultLane,
    rowCount,
    showUnreachable,
  ]);

  // In-place theme re-tint (GRAPH-11 / D-12): re-read the CSS lane + chip colors
  // and reassign `.tint` on live dots, re-stroke edges, and re-draw decorations.
  // NO app.destroy, NO remount — the mount effect above does not depend on `theme`.
  useEffect(() => {
    if (!viewport) return;
    const laneColors = readLaneColors();
    laneColorsRef.current = laneColors;
    chipColorsRef.current = readChipColors();
    for (const [index, sprite] of liveDotsRef.current) {
      placeDot(sprite, renderable[index], defaultLane, laneColors);
    }
    if (edgesGfxRef.current) {
      renderEdges(
        edgesGfxRef.current,
        data.edges,
        positionsBySha,
        defaultLane,
        laneColors,
        showUnreachable
      );
    }
    redecorateRef.current?.();
  }, [
    theme,
    viewport,
    renderable,
    data.edges,
    positionsBySha,
    defaultLane,
    showUnreachable,
  ]);

  // Surface selection (GRAPH-02/GRAPH-12). Precedence: missing-data skeleton →
  // rate-limit → network error → empty repo → the canvas. During a
  // stale-while-revalidate background sync (hasData true) the canvas stays
  // mounted and the toolbar's `Syncing…` pill shows over it.
  const showEmpty =
    !hasData && !isSyncing && !showSkeleton && errorKind === "none";

  // DRAWER-02/03/07 drawer inputs for the active commit, derived from the SAME
  // RSC data the scene already holds (no new fetch): parents from the edge set,
  // and the type/domain/explanation classification from the per-sha meta.
  const drawerParents = useMemo(
    () => deriveParents(data.edges, activeSha),
    [data.edges, activeSha]
  );
  const drawerClassification = useMemo(() => {
    if (!activeSha) return null;
    const meta = metaBySha.get(activeSha);
    const parsed = parseClassification(meta?.types, meta?.domains);
    return { ...parsed, explanation: meta?.explanation ?? null };
  }, [activeSha, metaBySha]);

  let surface: React.ReactNode;
  if (showSkeleton) {
    surface = <GraphProgressSkeleton count={progress} />;
  } else if (errorKind === "rate-limit") {
    surface = <GraphRateLimitState retryAt={retryAt} />;
  } else if (errorKind === "network") {
    surface = <GraphNetworkErrorState />;
  } else if (showEmpty) {
    surface = <GraphEmptyState />;
  } else {
    surface = (
      <div className="relative h-[600px] w-full">
        <div
          ref={canvasHostRef}
          data-testid="graph-viewport"
          data-owner={owner}
          data-repo={repo}
          className="absolute inset-0"
        />
        {/* GRAPH-15 / DRAWER-08 single HTML-overlay hover tooltip (D-16). */}
        <GraphTooltip tooltip={tooltip} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <Network className="w-5 h-5 text-neon-cyan" />
          Graph
        </h1>
        <span className="text-sm text-foreground-muted">
          {layout.nodes.length} commit{layout.nodes.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Contained card (not full-bleed, D-03). backgroundAlpha:0 on the Pixi
          canvas lets this card chrome show through. */}
      <div className="rounded-lg border border-border bg-[var(--background-card)] overflow-hidden">
        <GraphToolbar
          onRefresh={refresh}
          isSyncing={isSyncing}
          showRewritten={showRewritten}
          onToggleRewritten={() => setShowRewritten((v) => !v)}
        />
        {surface}
      </div>

      {/* DRAWER-01..09: slide-in commit inspector. Portals out of the card; open
          state is driven entirely by the validated `?c={sha}` url-state. */}
      <CommitDrawer
        owner={owner}
        name={repo}
        sha={activeSha}
        classification={drawerClassification}
        aiExplanationsEnabled={data.aiExplanationsEnabled}
        parents={drawerParents}
        onOpenChange={(open) => {
          if (!open) closeCommit();
        }}
        onSelectSha={openCommit}
      />
    </div>
  );
}
