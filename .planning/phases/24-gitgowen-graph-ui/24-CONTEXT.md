# Phase 24: GitGowen Graph UI - Context

**Gathered:** 2026-07-09
**Status:** Ready for planning

<domain>
## Phase Boundary

The rendering + interaction layer for GitGowen: a Pixi.js v8 canvas on the repo viewer's graph tab (pan/zoom via `pixi-viewport`, ~500-object viewport virtualization, lane-colored dots, curved merge strokes, branch/tag chips, deduped avatars, inline AI classification badges), a slide-in commit drawer reusing the v1.1 sheet pattern with `?c={sha}` URL state, the `graphStalenessMs` setting, all 6 synthwave themes driving canvas colors, and the leak-free WebGL lifecycle across Fast Refresh (GRAPH-01…15, DRAWER-01…09, SETTING-02). Closes with the deferred Phase 16/17 real-repo UAT checklists.

**In scope:** the graph route/tab, Pixi renderer + virtualization, theming of the canvas, sync-trigger/skeleton/staleness UX, rewritten-history toggle, commit drawer + URL state, tooltips, settings control, error states, real-repo UAT close-out.

**Out of scope:** layout computation (Phase 23 owns the engine; this phase only consumes `CommitLayout` grid positions and applies pixels), diff viewer rebuild (DRAWER-09 links out to the v1.1 file viewer), cross-linking with the existing Commits tab (deliberately not done this phase).

</domain>

<decisions>
## Implementation Decisions

### Route & tab placement
- **D-01:** "Graph" tab placed in the tab bar right after "Commits".
- **D-02:** Graph tab and existing Commits tab stay independent — no cross-linking this phase. DRAWER-09's link to the v1.1 file viewer is the only mandated cross-link.
- **D-03:** **Contained canvas.** The canvas sits inside the standard content container with the usual padding/card chrome, matching the other viewer tabs (not full-bleed).

### Staleness & sync UX
- **D-04:** **Stale-while-revalidate.** When data exists but is older than `graphStalenessMs`, render the existing graph immediately, kick off background sync, and show a subtle "syncing…" indicator. The GRAPH-02 progress skeleton (with growing commit count) applies only to the missing-data case.
- **D-05:** Skeleton commit count and sync indicator update by **polling a sync-status endpoint every 1–2s** while a sync is active; polling stops when idle. No SSE/streaming infra.
- **D-06:** When a background sync completes while the user is viewing the graph, **auto-append new commits silently** — safe because Phase 23's D-01 lock-and-append guarantees existing positions never move.
- **D-07:** A small **refresh button on the graph toolbar** forces a sync regardless of staleness.

### Rewritten-history (unreachable commits) toggle
- **D-08:** The "Show rewritten history" toggle lives **on the graph toolbar** (next to the refresh button). It is **ephemeral** — resets to hidden on every visit, honoring the default-hidden rule (research pitfall #2).
- **D-09:** When shown, unreachable commits render **ghosted**: dots/strokes/chips at reduced opacity with dashed edge strokes.
- **D-10:** Unreachable commits are **fully interactive** when visible — clickable (opens the drawer, writes `?c={sha}`) with working hover tooltips.

### Theming
- **D-11:** Lane colors **reuse the existing `--chart-1..5` tokens** per theme, cycled by `laneIdx` mod 5 — consistent with dashboard charts, no new palette design.
- **D-12:** Pixi obtains theme colors **at runtime via `getComputedStyle` + oklch→hex conversion**, refreshed once per theme switch. CSS stays the single source of truth; no parallel TS color map.
- **D-13:** Classification type badges use **fixed semantic colors across all themes** (feat=green-ish, fix=red-ish, docs=blue-ish, …) so badge meaning stays learnable; only canvas/lanes re-theme.
- **D-14:** Tag chips are **shape-distinct** from branch chips: branch chips are rounded rectangles in lane color; tag chips use a different shape (pointed/label style) in a single muted color family (satisfies GRAPH-07 via shape).

### Renderer architecture
- **D-15:** **Vanilla Pixi.js v8 — no `@pixi/react`.** The Pixi Application is managed imperatively inside one `'use client'` component + hooks. Resolves the roadmap-text conflict (former Phase 19 named `@pixi/react`; the Phase 24 rewrite drops it): GRAPH-13's leak-free lifecycle (AbortController-guarded async init, full `destroy(true, {children:true, texture:true, textureSource:true})`) is easier to get exactly right without a reconciler, and it is one less dependency. `pixi-viewport` for pan/zoom remains locked by GRAPH-04.
- **D-16:** Hover tooltips (GRAPH-15, DRAWER-08) are **HTML overlays** positioned from Pixi hit events — free theming via existing CSS tokens, crisp text; only one tooltip exists at a time so there is no perf cost.
- **D-17:** **Semantic zoom.** Below a zoom threshold, chips/avatars/badges fade out, keeping just dots + strokes so the shape of history stays legible (and draw calls drop) at 2,000+ commits.

### Real-repo UAT close-out (deferred Phase 16/17 checklists)
- **D-18:** **Split by risk:** a dedicated throwaway test repo (created fresh on the user's GitHub) hosts the destructive scenarios (force-push recovery, kill-mid-sync); a real repo covers authentic-history checks. Never force-push a repo that matters.
- **D-19:** For the GRAPH-14 performance check, Claude picks suitable public repos at UAT time (one ~2–5k commits, one ~10k+).
- **D-20:** Cost-cap/classifier UAT runs on the currently configured AI provider against a small repo with the cost cap set low to prove it trips — trivial spend.
- **D-21:** UAT is run as a conversational checklist via `/gsd-verify-work` — the user drives the app, Claude walks the items (these were deferred precisely because they are human_needed).

### Claude's Discretion
- **Route location** (user explicitly deferred): working default is inside the existing viewer — `src/app/(viewer)/[owner]/[repo]/graph/` → URL `/{owner}/{repo}/graph`, reusing the viewer `layout.tsx` shell. The `/repo/` prefix in GRAPH-01's text predates the current route structure; "tab in the existing viewer layout" is the governing intent. Planner may finalize the exact segment naming.
- Theme-switch recolor mechanics (re-tint objects in place vs partial redraw) — any approach satisfying GRAPH-11's no-remount/no-flicker rule.
- Exact semantic-zoom threshold values, tooltip positioning details, oklch→hex conversion utility choice, sync-status endpoint shape, and pixi.js/pixi-viewport version pinning.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase spec & requirements
- `.planning/ROADMAP.md` §"Phase 24: GitGowen Graph UI" — goal, description, 5 success criteria (canonical).
- `.planning/ROADMAP.md` §"Phase 19: Per-Repo Graph UI" — the fuller former-v1.2 spec this phase re-sequences (RSC `page.tsx` → `dynamic({ssr:false})` client panel, react-query `initialData`, parallelization D1/D2/D3 notes). Note: its `@pixi/react` mention is superseded by D-15.
- `.planning/REQUIREMENTS.md` GRAPH-01…15, DRAWER-01…09, SETTING-02 — the 25 locked requirements.

### Upstream seam (Phase 23 layout engine)
- `.planning/phases/23-gitgowen-layout-engine/23-CONTEXT.md` — D-02 grid-units contract (CommitLayout.x/y are grid indices, not pixels), D-04 unreachable flag this phase's toggle filters on, D-01 lock-and-append (what makes D-06 auto-append safe).
- `src/lib/graph/layout/spacing.ts` — `LAYOUT_SPACING` advisory pixel hints the renderer applies or overrides.
- `src/lib/graph/layout/index.ts` / `types.ts` — layout output types the renderer consumes.

### Design constraints & pitfalls
- `.planning/research/SUMMARY.md` §"Top 10 Pitfalls" #5 — the Pixi leak-free lifecycle pattern GRAPH-13 mandates (AbortController-guarded init + full-option destroy).
- `.planning/research/SUMMARY.md` §"Top 10 Pitfalls" #2 — force-push orphans default-hidden with toggle (governs D-08…D-10).

### Existing code this phase builds on
- `src/app/(viewer)/[owner]/[repo]/layout.tsx` + tab structure (`commits/`, `branches/`, `tree/`…) — the viewer shell the graph tab joins.
- `src/components/ui/sheet.tsx` — the v1.1 slide-in pattern DRAWER-01 reuses.
- `src/components/providers/theme-provider.tsx` (`THEMES`, `ThemeId`) and `src/app/globals.css` `[data-theme]` blocks with `--chart-1..5` oklch tokens — the theming source D-11/D-12 read from.
- `src/app/(dashboard)/settings/settings-client.tsx` + `src/app/api/settings` — where the `graphStalenessMs` control (SETTING-02) is added.
- Deferred UAT sources: Phase 16 & 17 verification docs' `human_needed` checklists (`.planning/phases/16-data-layer-sync-foundation/`, `.planning/phases/17-*/`).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/components/ui/sheet.tsx`: shadcn sheet — the mandated drawer base (DRAWER-01).
- `--chart-1..5` per-theme oklch tokens in `globals.css` (6 themes: tron, ares, clu, athena, aphrodite, poseidon): ready-made lane palette (D-11).
- `@tanstack/react-query` v5 already installed: powers stale-while-revalidate (D-04) and the RSC `initialData` handoff from the former Phase 19 spec.
- `src/lib/graph/layout/` (Phase 23): engine, persistence, `LAYOUT_SPACING` — the complete data source; this phase adds zero layout logic.

### Established Patterns
- Viewer tabs live as route segments under `src/app/(viewer)/[owner]/[repo]/` sharing `layout.tsx` — the graph tab follows this pattern.
- Theme switching stamps `[data-theme]` on the root; components read CSS custom properties — D-12 extends this to the canvas via `getComputedStyle`.
- Zero-framework-import discipline in `src/lib/graph/` — renderer code (React/Pixi) must live outside the engine modules; do not add Pixi imports under `src/lib/graph/layout/`.

### Integration Points
- **pixi.js and pixi-viewport are NOT yet dependencies** — this phase adds them (vanilla Pixi v8, per D-15).
- Input: `CommitLayout` rows + commit/ref/classification data via an RSC page → client panel with `dynamic({ssr:false})`.
- Sync trigger: reuses the Phase 16/21 sync orchestrator; this phase adds the staleness check (`graphStalenessMs`), a sync-status polling endpoint (D-05), and the toolbar force-refresh (D-07).
- Settings: `graphStalenessMs` (default 5 min) joins the existing settings page/API.
- Drawer file entries link to the existing v1.1 file viewer routes (DRAWER-09).

</code_context>

<specifics>
## Specific Ideas

- Badge colors must stay semantically stable across themes ("fix" always reads as fix) — only the canvas/lane palette re-themes (D-13).
- Rewritten history is a forensic lens, not a mode: toolbar toggle, always resets to hidden, ghosted+dashed rendering, but fully clickable while on (D-08…D-10).
- The graph should feel like the other viewer tabs (contained in the standard card chrome), not a separate full-bleed app surface (D-03).

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. (Cross-linking the Commits tab ↔ graph via `?c={sha}` was considered and explicitly not adopted for this phase; a future phase could add it.)

</deferred>

---

*Phase: 24-gitgowen-graph-ui*
*Context gathered: 2026-07-09*
