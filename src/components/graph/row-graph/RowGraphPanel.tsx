"use client";

import { useMemo, useRef, useState } from "react";
import { Network } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { readLaneColors } from "@/components/graph/theme-colors";
import { useContainerWidth } from "@/hooks/use-container-width";
import { useGraphSync } from "@/components/graph/use-graph-sync";
import { GraphToolbar } from "@/components/graph/GraphToolbar";
import { CommitDrawer } from "@/components/graph/CommitDrawer";
import { CommitDetailDock } from "@/components/graph/CommitDetailDock";
import {
  deriveParents,
  parseClassification,
} from "@/components/graph/commit-drawer-data";
import {
  GraphProgressSkeleton,
  GraphEmptyState,
  GraphRateLimitState,
  GraphNetworkErrorState,
} from "@/components/graph/graph-states";
import type {
  GraphDataDTO,
  GraphCommitMetaDTO,
} from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";
import { buildRowItems } from "./row-graph-model";
import {
  layoutRowItems,
  buildGutterModel,
  computeGutterLayout,
} from "./row-graph-geometry";
import { RowGraphList } from "./RowGraphList";

/**
 * GitGowen row-graph panel (24-11) — the GitKraken-style row-per-commit list +
 * SVG gutter that replaces the Pixi canvas at the route level.
 *
 * It reuses the SAME shell as the retired CommitGraphPanel — the presentational
 * `GraphToolbar` (theme dots + Show-rewritten + Refresh) driven by `useGraphSync`,
 * and the `graph-states` surfaces with identical precedence (skeleton →
 * rate-limit → network → empty → list). Interactivity landed in 24-12: CONTROLLED
 * row selection (`activeSha`/`onSelectCommit`/`onCloseCommit`) with keyboard
 * activation, the detail surface (wide → `CommitDetailDock`, narrow → the slide-in
 * `CommitDrawer`), and virtualization via the windowed `RowGraphList`.
 *
 * Theme re-tint (GRAPH-11 / D-12): `laneColors` is state re-read from
 * `readLaneColors()` in an effect keyed on the active theme, so switching any of
 * the six themes recolors the gutter lanes/dots/edges + branch chips IN PLACE —
 * the panel never remounts and the memoized geometry is never rebuilt. Type
 * badges stay theme-INDEPENDENT (D-13). Show-rewritten is a fresh `useState(false)`
 * per mount, so the lens resets to hidden every visit (D-08).
 */
export default function RowGraphPanel({
  data,
  owner,
  repo,
  activeSha,
  onSelectCommit,
  onCloseCommit,
}: {
  data: GraphDataDTO;
  owner: string;
  repo: string;
  /**
   * Selection is CONTROLLED by the caller (24-12): the standalone route binds it
   * to the validated `?c={sha}` URL state (deep-linkable), while the inline pane
   * uses local state so it never fights the dashboard for the shared URL. `null`
   * = drawer closed; a value is always a full sha already in `data.positions`.
   */
  activeSha: string | null;
  onSelectCommit: (sha: string) => void;
  onCloseCommit: () => void;
}) {
  const { theme } = useTheme();

  // Responsive detail presentation (24-12): dock the drawer content in a right
  // rail when the panel itself is wide enough (works in both the full-width route
  // and the narrower slide-in pane), else fall back to the slide-in Sheet.
  const rootRef = useRef<HTMLDivElement>(null);
  const containerWidth = useContainerWidth(rootRef);
  const DOCK_MIN_WIDTH = 960;
  /** px reserved for the detail dock (width + gap) when it's shown beside the graph. */
  const DOCK_RESERVE = 376;
  const docked = containerWidth >= DOCK_MIN_WIDTH && !!activeSha;
  // 24-13: size the gutter to the width the graph card actually gets (minus the
  // dock when it's open) so the message + meta columns never collapse / overflow.
  const gutterAvailableWidth = docked
    ? Math.max(0, containerWidth - DOCK_RESERVE)
    : containerWidth;

  // D-08 ephemeral toggle — resets to hidden on every mount (never persisted).
  const [showRewritten, setShowRewritten] = useState(false);

  // D-04/06/07 sync + staleness controller (reused verbatim).
  const hasData = data.positions.length > 0;
  const { isSyncing, progress, errorKind, retryAt, showSkeleton, refresh } =
    useGraphSync({
      owner,
      name: repo,
      hasData,
      lastSyncedAt: data.lastSyncedAt,
    });

  // sha → per-commit meta (types/domains/explanation) for the drawer, derived from
  // the SAME RSC data the rows already hold (no new fetch).
  const metaBySha = useMemo(() => {
    const m = new Map<string, GraphCommitMetaDTO>();
    for (const c of data.commitMeta) m.set(c.sha, c);
    return m;
  }, [data.commitMeta]);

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

  // GRAPH-08: the default-branch head's raw lane, which the geometry swap maps to
  // the leftmost display column. Falls back to lane 0 when no default is marked.
  const defaultLane = useMemo(() => {
    const sha = data.defaultBranchHeadSha;
    if (!sha) return 0;
    const p = data.positions.find((q) => q.sha === sha);
    return p ? p.laneIdx : 0;
  }, [data.defaultBranchHeadSha, data.positions]);

  // GRAPH-11 live lane colors. Derived during render, keyed on the active theme:
  // `ThemeProvider.setTheme` writes `document.documentElement.dataset.theme`
  // synchronously before the re-render, so re-reading CSS here recolors the
  // gutter + chips IN PLACE with NO panel remount and NO geometry rebuild
  // (laneColors flow to RowGraphList as a plain prop). This is an ssr:false
  // island, so `document` exists at render.
  const laneColors = useMemo<number[]>(() => {
    // `theme` is the reactive trigger: readLaneColors() reads the CSS tokens off
    // `[data-theme]`, so the palette must be recomputed whenever the theme flips
    // (GRAPH-11). Referencing it here makes that dependency explicit.
    void theme;
    return typeof document !== "undefined" ? readLaneColors() : [];
  }, [theme]);

  // Models: rowItems → placed offsets → gutter geometry. Rebuilt only when the
  // data or the Show-rewritten lens changes; laneColors flow separately as a prop
  // so a theme change never rebuilds any of this.
  const rowItems = useMemo(
    () => buildRowItems(data, { showUnreachable: showRewritten }),
    [data, showRewritten]
  );
  const { placed, totalHeight } = useMemo(
    () => layoutRowItems(rowItems),
    [rowItems]
  );
  // Adaptive gutter geometry (24-13): compress lane pitch + dots for many-lane
  // repos so the gutter fits the available width instead of forcing a horizontal
  // page scrollbar and starving the message column.
  const gutterLayout = useMemo(
    () => computeGutterLayout(data.laneCount, gutterAvailableWidth),
    [data.laneCount, gutterAvailableWidth]
  );
  const gutterModel = useMemo(
    () => buildGutterModel(placed, data, defaultLane, gutterLayout.laneWidth),
    [placed, data, defaultLane, gutterLayout.laneWidth]
  );
  const commitCount = useMemo(
    () => rowItems.reduce((n, i) => n + (i.kind === "commit" ? 1 : 0), 0),
    [rowItems]
  );

  // Surface precedence (GRAPH-02/12): skeleton → rate-limit → network → empty →
  // the list. During a stale-while-revalidate background sync the list stays
  // mounted and the toolbar's Syncing… pill shows over it.
  const showEmpty =
    !hasData && !isSyncing && !showSkeleton && errorKind === "none";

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
      <div
        data-testid="row-graph-surface"
        data-owner={owner}
        data-repo={repo}
      >
        <RowGraphList
          placed={placed}
          totalHeight={totalHeight}
          gutterModel={gutterModel}
          laneColors={laneColors}
          gutterColWidth={gutterLayout.colWidth}
          dotRadius={gutterLayout.dotRadius}
          activeSha={activeSha}
          onSelectCommit={onSelectCommit}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4" ref={rootRef}>
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
          <Network className="h-5 w-5 text-neon-cyan" />
          Graph
        </h1>
        <span className="text-sm text-foreground-muted">
          {commitCount} commit{commitCount !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="flex gap-4">
        {/* Contained card (D-03). */}
        <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-border bg-[var(--background-card)]">
          <GraphToolbar
            onRefresh={refresh}
            isSyncing={isSyncing}
            showRewritten={showRewritten}
            onToggleRewritten={() => setShowRewritten((v) => !v)}
          />
          {surface}
        </div>

        {/* Wide screens: dock the detail beside the graph (24-12). */}
        {docked && activeSha && (
          <CommitDetailDock
            owner={owner}
            name={repo}
            sha={activeSha}
            classification={drawerClassification}
            aiExplanationsEnabled={data.aiExplanationsEnabled}
            parents={drawerParents}
            onClose={onCloseCommit}
            onSelectSha={onSelectCommit}
          />
        )}
      </div>

      {/* DRAWER-01..09: narrow screens use the slide-in Sheet (suppressed while
          docked so the detail never shows twice). Driven by the controlled
          selection — url-state on the route, local state in the pane. */}
      <CommitDrawer
        owner={owner}
        name={repo}
        sha={docked ? null : activeSha}
        classification={drawerClassification}
        aiExplanationsEnabled={data.aiExplanationsEnabled}
        parents={drawerParents}
        onOpenChange={(open) => {
          if (!open) onCloseCommit();
        }}
        onSelectSha={onSelectCommit}
      />
    </div>
  );
}
