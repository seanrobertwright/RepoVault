# Phase 24: GitGowen Graph UI — REDESIGN Plan Outline

**Generated:** 2026-07-10
**Mode:** redesign (major UX rework, user-approved) · chunked (outline + plan 24-11 authored now)
**Trigger:** UAT review of the Pixi pan/zoom canvas vs. GitKraken Desktop → user chose a full redesign and approved the mockup at `24-REDESIGN-MOCKUP.html`.

**Redesign goal:** Replace the free-floating Pixi pan/zoom canvas with a **GitKraken-style row-per-commit list + graph gutter** — a fixed-width branch/tag chip column → a colored lane gutter (avatar-in-dot, filled merge nodes, curved bezier edges) → a commit-message column (bold subject + muted scope + grayed description) → right meta (type badge · avatar · relative time), with day separators and a docked detail panel on wide screens. This is a **rendering change only**: `loadGraphData`/`GraphDataDTO`, the Phase 23 lane engine, classification, `theme-colors`, `CommitDrawer`, `commit-sha`/`use-commit-url-state`, the toolbar, sync hooks, and state surfaces are all **reused as-is**.

---

## Key design decisions

| Decision | Choice | Why |
|----------|--------|-----|
| **Gutter renderer** | **SVG** (React-declarative, not canvas) | Crisp lanes/curves at any DPI; theme re-tint (GRAPH-11) is a plain React re-render of `stroke`/`fill` from `laneColorFor` — no imperative WebGL lifecycle, no leak surface (retires GRAPH-13 risk entirely). Text stays in the DOM (message column is real, selectable, accessible). |
| **Row/gutter alignment** | Single **offset model**: every list item (commit row or day separator) has a computed `top`/`height`; the absolute-positioned gutter SVG draws each dot at that commit's `top + ROW_HEIGHT/2` | Guarantees pixel alignment between DOM rows and the gutter overlay through separators, and makes the switch to windowed rendering (24-12) a drop-in (offsets already absolute). |
| **Virtualization** | **`@tanstack/react-virtual` (already a dependency — no install)**, deferred to **24-12** | 24-11 renders the full list with absolute offsets; 24-12 windows the DOM rows (and gutter) to the visible range. GRAPH-05/14 (~2–5k smooth, ~10k usable) is a perf concern, correctly sequenced after the static render is proven. |
| **Detail panel** | **Responsive: dock + sheet.** Dock `CommitDrawer` *content* in a right rail on wide screens (≥ `lg`); reuse the existing `Sheet` slide-in on narrow. Deferred to **24-12**. | Reuses the built drawer content (DRAWER-02/03/07/09) verbatim; only the container changes by breakpoint. |
| **Avatar-in-dot** | **Initials** in 24-11 (reuse `initialsFor`), author **image** (allowlisted `<image>` clip) as a 24-12 enhancement | The approved mockup itself renders initials ("SW") in the dot and meta — initials is faithful, not a reduction. Image loading reuses the `avatar-url.ts` allowlist (T-24-04-01). |
| **Pixi retirement** | Deferred to **24-13** (dedicated cleanup) | 24-11 swaps `graph-client` to the new renderer (Pixi becomes dead code but still compiles → vitest gate stays green). 24-13 deletes the Pixi tree + drops `pixi.js`/`pixi-viewport` + retires Pixi e2e specs once the row-graph fully replaces it. |

---

## Plans

| Plan ID | Objective | Wave | Depends On | Requirements | Files (est.) |
|---------|-----------|------|------------|--------------|--------------|
| **24-11** *(authored now)* | **Static row-list + graph-gutter renderer.** Pure row/gutter models + geometry (day separators, conventional-subject split, offset layout, bezier gutter paths); SVG gutter (lane lines, avatar-in-dot, filled merge nodes, curved edges) + `CommitRow` (chips → message → meta) + `RowGraphList`; `RowGraphPanel` composing the reused `GraphToolbar` + `useGraphSync` + state surfaces, with **live theme re-tint (GRAPH-11)** and the Show-rewritten ghost filter; swap `graph-client` to the new panel. Non-interactive, full-list (no windowing yet). | 1 | — | GRAPH-02, GRAPH-03, GRAPH-06, GRAPH-07, GRAPH-08, GRAPH-09, GRAPH-10, GRAPH-11, GRAPH-12 | ~13 (10 new, 3 mod) |
| **24-12** *(outline only)* | **Interactions + virtualization + detail dock.** Row select → highlight + `?c={sha}` (reuse `use-commit-url-state`) + open detail; deep-link `?c=` selects & scrolls to the row; keyboard navigation + focus states; **virtualize** the row list & window the gutter via `@tanstack/react-virtual` (GRAPH-05/14); **dock** `CommitDrawer` content on wide screens, `Sheet` slide-in on narrow; optional dot/chip hover tooltips (`GraphTooltip`, GRAPH-15/DRAWER-08); optional author-image-in-dot. | 2 | 24-11 | GRAPH-04, GRAPH-05, GRAPH-14, GRAPH-15, DRAWER-01, DRAWER-02, DRAWER-03, DRAWER-04, DRAWER-05, DRAWER-06, DRAWER-07, DRAWER-08, DRAWER-09 | ~8–10 |
| **24-13** *(outline only)* | **Pixi retirement & cleanup.** Delete `CommitGraphPanel.tsx`, `use-pixi-app.ts`, `use-viewport-cull.ts`, `use-graph-layout.ts`, `scene/{dots,edges,chips,avatars,badges}.ts` + their tests; drop `pixi.js` + `pixi-viewport` from `package.json`; retire/replace the Pixi e2e specs (`graph-lifecycle`, `graph-drawer`) with row-graph equivalents. **Keep** the pure survivors still used by the row-graph: `scene-math.ts` (`bezierControlPoints`, `defaultBranchDisplayLane`, `sanitizeChipLabel`), `theme-colors.ts`, `scene/badge-palette.ts`, `scene/avatar-url.ts`. | 3 | 24-12 | GRAPH-13 (retire), no new reqs | ~12 (mostly deletions) |

---

## Reuse / Replace / Retire

**Reuse as-is (do NOT touch, except the one additive DTO field noted):**
`loadGraphData` + `GraphDataDTO` (24-11 adds only a derived `description` field from the already-selected `message` — no new query), Phase 23 lane engine + 24-09 backfill, `theme-colors.ts` (`readLaneColors`/`laneColorFor`/`readThemeColor`, incl. 24-10 oklch fix), `scene/badge-palette.ts` (`primaryType`/`badgeColorForType`/`typedCommitCount`), `scene/avatar-url.ts` (`initialsFor`/`isAllowedAvatarUrl`), `scene-math.ts` (`bezierControlPoints`/`defaultBranchDisplayLane`/`sanitizeChipLabel`), `GraphToolbar.tsx`, `use-graph-sync.ts`, `use-sync-status.ts`, `graph-states.tsx`, `CommitDrawer.tsx` + `commit-drawer-data.ts`, `commit-sha.ts` + `use-commit-url-state.ts`, `GraphTooltip.tsx` + `tooltip-position.ts`, route (`page.tsx`), Graph tab (24-08).

**Replace (rendering only):** the Pixi scene inside `CommitGraphPanel.tsx` → new `src/components/graph/row-graph/*` row-list-with-gutter renderer, wired via `graph-client.tsx`.

**Retire (24-13):** `CommitGraphPanel.tsx`, `use-pixi-app.ts`, `use-viewport-cull.ts`(+test), `use-graph-layout.ts`(+test), `scene/{dots,edges,chips,avatars,badges}.ts`, `pixi.js` + `pixi-viewport` deps, Pixi e2e specs.

---

## Multi-source coverage audit (redesign scope)

Every rendering/interaction item from the approved mockup + the phase requirements has an implementing plan. Nothing is dropped or reduced.

| Source item | Type | Plan |
|-------------|------|------|
| Row-per-commit list, day separators, compact ~36px rows | GOAL/mockup | 24-11 |
| Branch/tag chip column (HEAD/branch/feature/tag variants) | REQ GRAPH-06/07 | 24-11 |
| Graph gutter: lane lines, avatar-in-dot, filled merge nodes, curved bezier edges | REQ GRAPH-03 | 24-11 |
| Default branch → leftmost lane | REQ GRAPH-08 | 24-11 |
| Message column: bold subject + muted scope + grayed description | GOAL/mockup | 24-11 |
| Right meta: type badge · avatar · relative time | REQ GRAPH-09/10 | 24-11 |
| Live theme re-tint of lanes/dots/edges (no remount) | REQ GRAPH-11 / D-11/D-12 | 24-11 |
| Show-rewritten-history ghost filter (ephemeral, resets off) | D-08/D-09/D-10 | 24-11 |
| First-visit progress skeleton; empty/rate-limit/network states | REQ GRAPH-02/12 | 24-11 (reuse) |
| Row select → `?c={sha}` + open detail; deep-link selects/scrolls | REQ DRAWER-06 | 24-12 |
| Docked detail panel (wide) / slide-in sheet (narrow) | REQ DRAWER-01..05,07,09 | 24-12 |
| Windowed/virtualized list; ~2–5k smooth, ~10k usable | REQ GRAPH-05/14 | 24-12 |
| Vertical scroll (replaces pan/zoom) | REQ GRAPH-04 | 24-12 |
| Dot/chip hover tooltips | REQ GRAPH-15 / DRAWER-08 | 24-12 |
| Leak-free lifecycle | REQ GRAPH-13 | 24-13 (retired — SVG has no WebGL lifecycle) |
| Toolbar: theme swatches + Show-rewritten + Refresh | mockup | 24-11 (reuse `GraphToolbar`) |

No unplanned items. Exclusions: `SETTING-02` + `GRAPH-01` already shipped (24-02/24-08); v0.2+ deferred requirements out of scope.

---

## Rationale

The redesign is a rendering swap over an unchanged data layer, so it decomposes cleanly along the **render → interact → retire** axis. 24-11 owns the headline risk — *does a DOM row-list + SVG gutter faithfully reproduce the approved mockup with the real DTO across all six themes?* — and delivers a colored, correct, **static** graph so the user can verify fidelity before interactions or perf work land on top. The offset-based geometry it establishes is deliberately virtualization-shaped, so 24-12 adds windowing, selection, deep-linking and the docked drawer without reworking layout math. 24-13 retires the Pixi tree last, once the row-graph has fully replaced it, keeping the vitest gate green throughout (Pixi modules stay compilable dead code until then). This is chunked planning: **only 24-11 is authored now**; 24-12 and 24-13 will be authored after 24-11 executes and its render is UAT-confirmed.

## OUTLINE COMPLETE

Plans: 3 (24-11 authored, 24-12 + 24-13 outline-only)
