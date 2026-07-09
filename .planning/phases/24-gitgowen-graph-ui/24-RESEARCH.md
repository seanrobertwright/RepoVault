# Phase 24: GitGowen Graph UI - Research

**Researched:** 2026-07-09
**Domain:** WebGL commit-graph rendering (Pixi.js v8) in a Next.js 16 App Router client island, with URL-driven drawer state, runtime theme-token color extraction, and stale-while-revalidate sync UX.
**Confidence:** HIGH (stack/versions verified vs npm registry + official Pixi docs; integration surfaces verified by direct file reads; a few renderer micro-patterns tagged ASSUMED for planner confirmation)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** "Graph" tab placed in the tab bar right after "Commits".
- **D-02:** Graph tab and existing Commits tab stay independent — no cross-linking this phase. DRAWER-09's link to the v1.1 file viewer is the only mandated cross-link.
- **D-03:** **Contained canvas.** The canvas sits inside the standard content container with the usual padding/card chrome, matching the other viewer tabs (not full-bleed).
- **D-04:** **Stale-while-revalidate.** When data exists but is older than `graphStalenessMs`, render the existing graph immediately, kick off background sync, show a subtle "syncing…" indicator. The GRAPH-02 progress skeleton (with growing commit count) applies only to the missing-data case.
- **D-05:** Skeleton commit count and sync indicator update by **polling a sync-status endpoint every 1–2s** while a sync is active; polling stops when idle. No SSE/streaming.
- **D-06:** When a background sync completes while viewing the graph, **auto-append new commits silently** — safe because Phase 23's D-01 lock-and-append guarantees existing positions never move.
- **D-07:** A small **refresh button on the graph toolbar** forces a sync regardless of staleness.
- **D-08:** "Show rewritten history" toggle lives **on the graph toolbar**; **ephemeral** — resets to hidden on every visit (default-hidden rule, pitfall #2).
- **D-09:** When shown, unreachable commits render **ghosted**: dots/strokes/chips at reduced opacity with dashed edge strokes.
- **D-10:** Unreachable commits are **fully interactive** when visible — clickable (opens drawer, writes `?c={sha}`) with working hover tooltips.
- **D-11:** Lane colors **reuse the existing `--chart-1..5` tokens** per theme, cycled by `laneIdx` mod 5.
- **D-12:** Pixi obtains theme colors **at runtime via `getComputedStyle` + oklch→hex conversion**, refreshed once per theme switch. CSS stays single source of truth; no parallel TS color map.
- **D-13:** Classification type badges use **fixed semantic colors across all themes** (feat=green-ish, fix=red-ish, docs=blue-ish, …); only canvas/lanes re-theme.
- **D-14:** Tag chips are **shape-distinct** from branch chips: branch chips are rounded rects in lane color; tag chips use a different shape (pointed/label) in a single muted color family.
- **D-15:** **Vanilla Pixi.js v8 — no `@pixi/react`.** Pixi Application managed imperatively inside one `'use client'` component + hooks. `pixi-viewport` for pan/zoom locked by GRAPH-04.
- **D-16:** Hover tooltips (GRAPH-15, DRAWER-08) are **HTML overlays** positioned from Pixi hit events.
- **D-17:** **Semantic zoom.** Below a zoom threshold, chips/avatars/badges fade out, keeping dots + strokes only.
- **D-18:** **Split UAT by risk:** dedicated throwaway test repo for destructive scenarios (force-push, kill-mid-sync); a real repo for authentic-history checks. Never force-push a repo that matters.
- **D-19:** GRAPH-14 perf check: Claude picks public repos at UAT time (~2–5k commits, ~10k+).
- **D-20:** Cost-cap/classifier UAT runs on the configured AI provider against a small repo with cost cap set low to prove it trips.
- **D-21:** UAT run as a conversational checklist via `/gsd-verify-work`.

### Claude's Discretion
- **Route location** (user deferred): working default `src/app/(viewer)/[owner]/[repo]/graph/` → URL `/{owner}/{repo}/graph`, reusing the viewer `layout.tsx` shell. GRAPH-01's `/repo/` prefix predates the current route structure; "tab in the existing viewer layout" is the governing intent. Planner finalizes exact segment naming.
- Theme-switch recolor mechanics (re-tint in place vs partial redraw) — any approach satisfying GRAPH-11's no-remount/no-flicker rule.
- Exact semantic-zoom threshold values, tooltip positioning details, oklch→hex conversion utility choice, sync-status endpoint shape, pixi.js/pixi-viewport version pinning.

### Deferred Ideas (OUT OF SCOPE)
- None — discussion stayed within phase scope. Cross-linking Commits tab ↔ graph via `?c={sha}` was considered and explicitly NOT adopted this phase (future phase could add it).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| GRAPH-01 | Navigable Graph tab in existing viewer layout | Route `src/app/(viewer)/[owner]/[repo]/graph/`; tab added to `layout.tsx` tabs array (§Integration Map). Note Commits-tab discrepancy (Open Q1). |
| GRAPH-02 | First visit triggers sync if missing/stale; progress skeleton with growing count | Missing-data case only (D-04). Poll `GET /api/sync/repo/[owner]/[name]/status` → `{status,progress,total,lastError}` (already exists). |
| GRAPH-03 | Lane-colored dots + curved merge strokes | `LayoutResult.positions/edges` from Phase 23 × `LAYOUT_SPACING`; Pixi `Graphics.bezierCurveTo` (§Code Examples). |
| GRAPH-04 | Pan/zoom via `pixi-viewport` | `pixi-viewport@6.0.3`, peerDep `pixi.js >=8` — v8-compatible (VERIFIED npm). |
| GRAPH-05 | ≤~500 active Pixi objects regardless of commit count | Hand-rolled viewport culling + object pooling; `react-virtual` NOT applicable inside canvas (§Pattern 2). |
| GRAPH-06 | Branch chips float near HEAD in lane color | `Branch.headSha`/`isDefault` rows; chip = rounded rect Graphics + HTML/BitmapText. |
| GRAPH-07 | Tag chips visually distinct | D-14 shape-distinct pointed chip, muted color. `GitTag` rows. |
| GRAPH-08 | Default branch pins leftmost lane | Phase 23 layout already first-parent-trunk; `Branch.isDefault` → laneIdx 0 expected (verify in fixture). |
| GRAPH-09 | Avatars: initials fallback, deduped by login, `?s=32` | `Commit.authorLogin`; `Assets.load` texture cache keyed by login; CORS note (§Pattern 4). |
| GRAPH-10 | Inline classification type badge per commit | `CommitClassification.types` (JSON string); fixed semantic colors D-13. |
| GRAPH-11 | Renders across 6 themes; switch updates canvas without remount leak | Runtime `getComputedStyle` + oklch→hex; re-tint in place (§Pattern 3). |
| GRAPH-12 | Empty / rate-limit(retry-at) / network-error states | Status endpoint `lastError`; `GitHubRateLimitedError.resetAtMs`; empty = zero commits. |
| GRAPH-13 | Leak-free lifecycle across Fast Refresh | AbortController-guarded `Application.init` + full `destroy` (§Pattern 1, §Pitfall 1). |
| GRAPH-14 | 2,000 smooth / 10,000 usable | Virtualization + semantic zoom + sprite/pooling; cap default 2000 (SyncOptions.cap). |
| GRAPH-15 | Hover tooltip: subject + author + relative date | HTML overlay from Pixi hit event (D-16). |
| DRAWER-01 | Slide-in drawer reuses v1.1 pattern | `src/components/ui/sheet.tsx` (Radix Dialog, `side="right"`) — verified present. |
| DRAWER-02 | Full message, author, committer, parents, changed files, stats | `Commit.messageFull/additions/deletions/changedFiles`; **changed-file LIST not stored** → fetch on drawer-open (§Open Q2). Parents from `CommitParent`. |
| DRAWER-03 | Type badge + all domain badges | `CommitClassification.types` + `domains` (JSON strings). |
| DRAWER-04 | Copy-SHA button (full 40-char) | `navigator.clipboard.writeText(sha)`. |
| DRAWER-05 | Esc closes drawer | Radix Dialog handles Esc natively via `onOpenChange`. |
| DRAWER-06 | `?c={sha}` URL write + open-on-load | `nuqs` `useQueryState` (already a dep, used in 6 files) — §Pattern 5. |
| DRAWER-07 | Show explanation when enabled + present | `CommitClassification.explanation` (nullable); `UserSettings.enableAiExplanations`. |
| DRAWER-08 | Branch/tag chip hover tooltip: ref name + tip date | HTML overlay; `Branch.updatedAt`/`GitTag.taggedAt`. |
| DRAWER-09 | File entries link to v1.1 file viewer | Link to `/{owner}/{repo}/blob/...` or tree route (existing). |
| SETTING-02 | `graphStalenessMs` control (default 5 min) | **Column already exists** (`UserSettings.graphStalenessMs @default(300000)`). No migration. Wire GET/PUT in `/api/settings/sync` + card in `settings-client.tsx`. |
</phase_requirements>

## Summary

This is the integration phase that finally paints GitGowen. Every data dependency is already shipped and verified: the Phase 23 layout engine emits `LayoutResult` (integer-grid `positions` + `edges` + `laneCount`), `LAYOUT_SPACING` supplies advisory pixel hints, and the Phase 16/17 pipeline has populated `Commit`, `CommitParent`, `Branch`, `GitTag`, `CommitClassification`, `SyncState`, and `SyncJob`. **No schema migration is required** — `graphStalenessMs` and `enableAiExplanations` already exist on `UserSettings`. The work is almost entirely renderer + UI + wiring.

The renderer is vanilla Pixi.js v8 (`^8.19.0`, latest, verified) inside a single `'use client'` component that is `dynamic({ ssr: false })`-imported from an RSC `page.tsx`, with pan/zoom by `pixi-viewport@^6.0.3` (peerDep `pixi.js >=8`, v8-compatible — verified). The three genuine hazards are all known and mitigable: (1) WebGL context leaks across Fast Refresh — solved by AbortController-guarded async `init()` plus full-option `destroy`; (2) Pixi v8's own `app.destroy(true)` crash history around BatchableGraphics/generated textures (issues #11667/#11694) — mitigated by never calling destroy on a partially-initialized app and wrapping teardown defensively; (3) redraw-on-pan re-render storms — solved by mutating the Pixi scene imperatively (React owns only HTML overlays) and hand-rolled viewport culling to keep ≤500 live display objects.

For theming, the cleanest oklch→hex path needs **zero new dependencies**: read the token with `getComputedStyle`, assign it to a throwaway Canvas2D `fillStyle`, and read back the normalized sRGB bytes — the browser does the color-space conversion. `culori@^4.0.2` (verified, 1.3M weekly downloads) is the tested fallback if the canvas trick proves fiddly. URL state uses `nuqs` (already a dependency, already used in 6 client components), and the drawer reuses the existing shadcn `sheet.tsx` (Radix Dialog with `side="right"`, native Esc).

**Primary recommendation:** Install exactly two new packages — `pixi.js@^8.19.0` and `pixi-viewport@^6.0.3` (both verdict OK). Do oklch→hex with the zero-dependency Canvas2D trick. Structure the phase as: (D.1) Pixi client shell + leak-free lifecycle against layout fixtures → (D.2) viewport/virtualization/dots/strokes/chips/avatars/badges + theming → (D.3) drawer + `?c={sha}` + tooltips + sync/staleness UX + settings control + error states → (D.4) real-repo UAT close-out of the 9 deferred Phase 16/17 human_needed items.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Commit-graph WebGL render (dots/strokes/chips/avatars/badges) | Browser / Client (Pixi canvas) | — | GPU rendering + imperative pan/zoom must live in a `'use client'`, `ssr:false` island; never SSR a canvas (pitfall #10). |
| Layout computation | (consumed, not owned) | — | Phase 23 owns it. This phase applies `LAYOUT_SPACING` to grid coords only; zero layout logic (D-scope). |
| Graph data fetch for first paint | Frontend Server (RSC page.tsx) | API route | RSC reads Prisma → JSON prop → client island as react-query `initialData` (zero first-paint fetch). |
| Sync trigger + staleness gate | API / Backend | Client (poll) | Existing `POST /api/sync/...` (202+jobId) + `GET .../status`. Client polls every 1–2s (D-05). |
| Changed-file list for drawer | API / Backend (GitHub REST on demand) | — | Not persisted (§Open Q2); fetch `/commits/{sha}` at drawer-open. |
| Theme color extraction | Browser / Client | — | `getComputedStyle` on `document.documentElement` reads live `[data-theme]` tokens; canvas re-tints in place. |
| URL drawer state (`?c={sha}`) | Browser / Client (nuqs) | — | Client-side searchParam sync without scroll reset. |
| `graphStalenessMs` persistence | API / Backend | Database | `/api/settings/sync` GET/PUT + `UserSettings` (column exists). |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `pixi.js` | `^8.19.0` | WebGL scene graph, Graphics, Sprite, Container, Assets, Text | The v8 renderer this phase locks (D-15). Latest, actively published (2026-07-08), 758k weekly downloads. `[VERIFIED: npm registry]` |
| `pixi-viewport` | `^6.0.3` | Pan (drag) + zoom (wheel/pinch) + decelerate + culling hooks | GRAPH-04-locked. peerDep `pixi.js >=8` → **v8-compatible** (resolves the compat question). 99k weekly downloads, not deprecated. `[VERIFIED: npm registry]` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@tanstack/react-query` | `^5.91.3` (installed) | `initialData` handoff + stale-while-revalidate cache | D-04 SWR; RSC→client prop hydration. Already installed. `[VERIFIED: package.json]` |
| `nuqs` | `^2.8.9` (installed) | Type-safe `?c={sha}` URL state, no scroll reset | DRAWER-06. Already used in 6 client components. `[VERIFIED: package.json]` |
| shadcn `sheet` | in-repo | Slide-in drawer base | DRAWER-01/05. `src/components/ui/sheet.tsx`, Radix Dialog, `side="right"`, native Esc. `[VERIFIED: file read]` |
| `culori` | `^4.0.2` | oklch→hex fallback if the canvas trick is insufficient | Only if Canvas2D approach proves fiddly. 1.3M weekly downloads. `[VERIFIED: npm registry]` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Vanilla Pixi (D-15) | `@pixi/react` | Rejected by D-15: reconciler makes GRAPH-13's exact leak-free lifecycle harder and adds a dependency. Former Phase 19 named it; D-15 supersedes. |
| Canvas2D oklch→hex (0-dep) | `culori` / `colorjs.io@0.6.1` | Canvas trick = zero new deps + browser-exact sRGB. culori = tested, tree-shakeable, unit-testable in jsdom (jsdom Canvas2D color parsing is limited — see Open Q3). Recommend Canvas2D in browser, culori for unit tests. |
| Hand-rolled culling | `@pixi-essentials/cull@2.0.0` | Install only if profiling shows the hand-rolled viewport-rect filter is insufficient. SUMMARY flagged as optional. Adds a dep — defer. |
| Pixi `Text` labels | HTML overlay chips/tooltips (D-16) | D-16 locks HTML overlays for tooltips (crisp text, free theming). For in-canvas chip labels, Pixi `BitmapText` is cheaper than `Text` at scale. |

**Installation:**
```bash
npm install pixi.js@^8.19.0 pixi-viewport@^6.0.3
# Optional, only if unit-testing color conversion in jsdom proves necessary:
# npm install culori@^4.0.2
```

**Version verification (2026-07-09):**
- `pixi.js` — `npm view pixi.js version` → `8.19.0` (dist-tag latest), modified 2026-07-08. `[VERIFIED: npm registry]`
- `pixi-viewport` — `6.0.3` (latest), peerDependencies `{ "pixi.js": ">=8" }`, modified 2024-11-27. Stable/mature, not deprecated. `[VERIFIED: npm registry]`
- `culori` — `4.0.2` (latest). `[VERIFIED: npm registry]`

> **Pin note (Discretion):** Recommend pinning `pixi.js` to a caret on the current latest (`^8.19.0`). Several `app.destroy(true)` crash reports (issues #11667, #11694) cluster around v8.13.x; 8.19.0 is well past that. Pin tightly and treat any Pixi bump as a re-test of GRAPH-13.

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| pixi.js | npm | mature (v8 line) | 758k/wk | github.com/pixijs/pixijs | **OK** | Approved |
| pixi-viewport | npm | last pub 2024-11-27 | 99.7k/wk | github.com/davidfig/pixi-viewport | **OK** | Approved (no postinstall, not deprecated) |
| culori | npm | last pub 2025-06-27 | 1.33M/wk | github.com/Evercoder/culori | **OK** | Approved (optional/test-only) |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

All three cleared `gsd-tools query package-legitimacy check --ecosystem npm` with verdict `OK`, `postinstall: null`, `deprecated: false`, and real GitHub source repos. Verified against the npm registry (correct ecosystem). No cross-ecosystem confusion risk.

## Architecture Patterns

### System Architecture Diagram

```
                       Next.js App Router (/{owner}/{repo}/graph)
   ┌───────────────────────────────────────────────────────────────────────┐
   │  page.tsx (RSC, server)                                                │
   │    auth() → prisma reads: Commit, CommitParent, Branch, GitTag,        │
   │             CommitClassification, CommitLayout, SyncState              │
   │             ── serialize → JSON prop ──►                               │
   └───────────────┬───────────────────────────────────────────────────────┘
                   │  dynamic(() => import('./CommitGraphPanel'), {ssr:false,
                   │           loading: <GraphSkeleton/>})
                   ▼
   ┌───────────────────────────────────────────────────────────────────────┐
   │  CommitGraphPanel ('use client')                                       │
   │    react-query useQuery({ initialData: prop })  ◄── poll status 1–2s ──┐│
   │      │  data missing/stale? → POST /api/sync (D-04/07)                 ││
   │      ▼                                                                 ││
   │    useGraphLayout()  =  positions/edges × LAYOUT_SPACING (memo)        ││
   │      │                                                                 ││
   │      ▼                                                                 ││
   │  ┌─────────────────────────────────────────┐   ┌────────────────────┐ ││
   │  │ PixiStage (imperative, useРixiApp hook)  │   │ HTML overlay layer │ ││
   │  │  Application.init (AbortController-guard) │   │  tooltips (D-16)   │ ││
   │  │  Viewport(drag/pinch/wheel/decelerate)    │◄──│  positioned from   │ ││
   │  │   ├ edges Container  (bezier strokes)     │   │  Pixi hit events   │ ││
   │  │   ├ dots  Container  (pooled, culled)     │──►│                    │ ││
   │  │   ├ chips Container  (branch/tag)         │   └────────────────────┘ ││
   │  │   ├ avatars (Assets.load, deduped)        │                          ││
   │  │   └ badges  (semantic colors)             │   ┌────────────────────┐ ││
   │  │  'moved'/'zoomed' → cull + semantic zoom   │   │ Commit Drawer      │ ││
   │  │  click → setC(sha) ─────────────────────► │──►│ (sheet.tsx)        │ ││
   │  │  theme change → re-tint in place (D-12)    │   │  ?c={sha} via nuqs │ ││
   │  └─────────────────────────────────────────┘   │  fetch /commits/sha │ ││
   │     destroy(true,{children,texture,textureSource}) on unmount          ││
   └───────────────────────────────────────────────────────────────────────┘│
                   ▲                                                          │
   GET /api/sync/repo/[owner]/[name]/status ──────────────────────────────────┘
   POST /api/sync/repo/[owner]/[name]   (force refresh, 202 + jobId)
   PUT/GET /api/settings/sync  (graphStalenessMs)
```

### Recommended Project Structure
```
src/app/(viewer)/[owner]/[repo]/graph/
├── page.tsx                # RSC: prisma reads → JSON prop; dynamic ssr:false import
├── loading.tsx             # route-level skeleton (optional)
└── CommitGraphPanel.tsx    # 'use client' entry (dynamic-imported)

src/components/graph/        # client renderer + overlays (React/Pixi allowed here)
├── use-pixi-app.ts          # AbortController-guarded Application.init + destroy (GRAPH-13)
├── use-graph-layout.ts      # positions/edges × LAYOUT_SPACING (memoized, pure)
├── use-viewport-cull.ts     # visible-rect + overscan → ≤500 live objects
├── scene/
│   ├── dots.ts              # pooled dot sprites/graphics
│   ├── edges.ts             # bezier merge strokes
│   ├── chips.ts             # branch (rounded) + tag (pointed) chips
│   ├── avatars.ts           # Assets.load, dedupe by login, ?s=32, initials fallback
│   └── badges.ts            # classification type badge (semantic colors)
├── theme-colors.ts          # getComputedStyle → oklch→hex (Canvas2D trick)
├── CommitDrawer.tsx         # reuses sheet.tsx; ?c={sha} via nuqs
├── GraphToolbar.tsx         # refresh (D-07) + show-rewritten toggle (D-08)
├── GraphTooltip.tsx         # HTML overlay (D-16)
└── graph-states.tsx         # empty / rate-limit / network error (GRAPH-12)

src/app/api/repos/[owner]/[name]/graph/route.ts   # (optional) client refetch endpoint
# Modify: src/app/(viewer)/[owner]/[repo]/layout.tsx   (add Graph + Commits tabs)
# Modify: src/app/api/settings/sync/route.ts           (graphStalenessMs GET/PUT)
# Modify: src/app/(dashboard)/settings/settings-client.tsx (staleness card, SETTING-02)
```
> **Framework-import discipline (code_context):** Do NOT add Pixi/React imports under `src/lib/graph/layout/` — it is guarded by ESLint `no-restricted-imports` + a no-framework test. All renderer code lives under `src/components/graph/` and the route.

### Pattern 1: Leak-free Pixi v8 lifecycle (GRAPH-13)
**What:** Async `Application.init()` is a race against React unmount/Fast-Refresh. Guard it with an AbortController flag; on cleanup, only destroy if init completed; use full destroy options.
**When to use:** The single canvas-mount effect. This is the first thing to build and test.
```typescript
// Source: PixiJS v8 migration guide (pixijs.com/8.x/guides/migrations/v8) +
//   destroy signature (pixijs.download/dev/docs/app.Application.html)  [CITED]
// use-pixi-app.ts
export function usePixiApp(canvasHost: React.RefObject<HTMLDivElement>) {
  const appRef = useRef<Application | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    const app = new Application();
    (async () => {
      await app.init({
        antialias: true,
        backgroundAlpha: 0,          // let CSS card chrome show (D-03)
        resolution: window.devicePixelRatio,
        autoDensity: true,
        preference: "webgl",         // WebGPU is v0.4, not now (SUMMARY OQ4)
      });
      if (ac.signal.aborted) {       // unmounted during await → tear down now
        app.destroy(true, { children: true, texture: true, textureSource: true });
        return;
      }
      canvasHost.current?.appendChild(app.canvas);
      appRef.current = app;
      // ...build scene...
    })();
    return () => {
      ac.abort();
      const a = appRef.current;
      appRef.current = null;
      if (a) {
        try {
          a.destroy(true, { children: true, texture: true, textureSource: true });
        } catch { /* v8 destroy-on-null guard, issues #11667/#11694 */ }
      }
    };
  }, [canvasHost]);
  return appRef;
}
```
**Notes:** `destroy(true, ...)` — first arg `true` == `{ removeView: true }` (removes canvas). The second arg is scene-level `TextureDestroyOptions`. Wrap in try/catch because v8 has documented `destroy(true)` crashes when a generated texture or a null BatchableGraphics is present (issues #11667, #11694, #10586). Never call `destroy` on an app whose `init()` never resolved — the AbortController path handles that.

### Pattern 2: Viewport virtualization / object pooling (GRAPH-05, GRAPH-14)
**What:** Keep ≤500 live display objects regardless of total commits. On `pixi-viewport` `moved`/`zoomed` events, compute the visible world rect + overscan, map to the row range (rows are integer grid × `rowHeight`), and show only that slice from a reusable object pool.
**When to use:** As soon as dots/edges render. `@tanstack/react-virtual` is installed but is DOM-only — **it cannot virtualize inside a canvas**; hand-roll the math.
```typescript
// visible row window from viewport (rows are contiguous & sorted by Phase 23)
const rowHeight = LAYOUT_SPACING.rowHeight;           // 32
const top = viewport.top, bottom = viewport.bottom;   // world coords
const overscan = 20;
const firstRow = Math.max(0, Math.floor(top / rowHeight) - overscan);
const lastRow  = Math.floor(bottom / rowHeight) + overscan;
// acquire from pool for [firstRow, lastRow]; release rows outside back to pool
```
**Anti-pattern:** re-creating Graphics/Sprites every frame, or `Graphics.clear()` + full redraw on pan (v8 leak #11550 per SUMMARY pitfall #5). Prefer pooled sprites (a single dot atlas texture) and mutate `.position`/`.visible`/`.tint`.

### Pattern 3: Runtime theme colors + in-place re-tint (GRAPH-11, D-12)
**What:** CSS is the single source of truth. Read `--chart-1..5` from the live `[data-theme]` root, convert oklch→hex→number, and re-tint existing display objects (via `sprite.tint`) instead of remounting the app.
```typescript
// theme-colors.ts — zero-dependency oklch→hex via Canvas2D normalization  [ASSUMED]
const probe = document.createElement("canvas").getContext("2d")!;
export function cssColorToNumber(cssColor: string): number {
  probe.fillStyle = "#000";
  probe.fillStyle = cssColor;               // browser parses oklch(...) → sRGB
  const hex = probe.fillStyle as string;    // normalized "#rrggbb"
  return parseInt(hex.slice(1), 16);
}
export function readLaneColors(): number[] {
  const cs = getComputedStyle(document.documentElement);
  return [1,2,3,4,5].map(i => cssColorToNumber(cs.getPropertyValue(`--chart-${i}`).trim()));
}
// laneColor = laneColors[laneIdx % 5]  (D-11)
// On theme switch: recompute laneColors, then for each visible object set .tint — no remount (GRAPH-11).
```
> Subscribe to theme changes via the existing `useTheme()` context (`theme-provider.tsx`) — re-run `readLaneColors()` in an effect keyed on `theme`. The provider stamps `document.documentElement.dataset.theme`, so `getComputedStyle` reflects the new tokens synchronously.

### Pattern 4: Avatars — dedupe, lazy, `?s=32`, initials fallback (GRAPH-09)
**What:** Build a `Map<login, Texture>`; load each login's avatar once via `Assets.load(`https://avatars.githubusercontent.com/${login}?s=32`)`; on error render an initials sprite (BitmapText over a lane-colored circle).
**CORS:** `avatars.githubusercontent.com` serves permissive CORS headers, so WebGL texture upload works. Load lazily (only for visible commits) to avoid the "avatar storm" (SUMMARY). Dedupe by `Commit.authorLogin` (nullable — fall back to initials from `authorName`).

### Pattern 5: `?c={sha}` URL state (DRAWER-06)
**What:** Use `nuqs` `useQueryState("c")`. Opening the drawer calls `setC(sha)` (writes `?c=...`, no scroll reset). Reading a URL with `?c={sha}` on load opens the matching commit's drawer.
```typescript
// Source: nuqs (already a project dependency, used in 6 client files)  [VERIFIED: package.json]
const [c, setC] = useQueryState("c");         // string | null
// open:  setC(fullSha);   close/Esc: setC(null);
// on mount / c change: if (c) openDrawerFor(c);
```
> nuqs requires `<NuqsAdapter>` at the app root — verify it is already mounted (it must be, given 6 existing consumers). If the graph route is outside that provider tree, wrap the panel.

### Anti-Patterns to Avoid
- **SSR-ing the canvas:** always `dynamic({ ssr:false, loading:<GraphSkeleton/> })` (pitfall #10). WebGL has no server DOM.
- **React re-render on pan/zoom:** React must own ONLY HTML overlays (tooltips, drawer). The Pixi scene is mutated imperatively; do not drive `viewport` transforms through React state.
- **`Graphics.clear()` + redraw per frame:** v8 leak (#11550) — pool sprites, mutate transforms.
- **Parallel TS color map:** forbidden by D-12; read CSS at runtime.
- **Adding a `Commits` column duplication for the drawer file list:** the file list is fetched on demand, not persisted (Open Q2). Don't design a migration for it.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Pan/zoom/inertia/clamp | Custom wheel+drag math | `pixi-viewport` | GRAPH-04-locked; handles pinch, decelerate, clamp, `moved`/`zoomed` events for culling. |
| oklch→hex | Hand-rolled OKLCH matrix math | Canvas2D trick (0-dep) or `culori` | Color-space conversion is subtle (gamut mapping); browser/culori are correct. |
| URL search param sync | `useSearchParams` + manual `router.replace` | `nuqs` | Already the project standard; avoids scroll-reset and race bugs. |
| Slide-in drawer + Esc + focus trap | Custom portal | `sheet.tsx` (Radix Dialog) | DRAWER-01/05 mandate reuse; Radix gives Esc + focus trap free. |
| Sync-status polling contract | New endpoint shape | `GET /api/sync/repo/[owner]/[name]/status` | Already returns `{status,progress,total,lastError}` (SyncStatus contract). |
| Force-refresh trigger | New sync worker | `POST /api/sync/repo/[owner]/[name]` | Already 202+jobId; manual POST never gated by staleness (D-07). |

**Key insight:** Almost every non-rendering concern already has a shipped, tested seam. The only genuinely new engineering is the Pixi scene + its lifecycle. Keep custom code inside `src/components/graph/`.

## Runtime State Inventory

> This is a greenfield rendering phase (additive UI on existing data), not a rename/refactor. Included for completeness because it modifies settings + adds a tab.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `graphStalenessMs` **already** on `UserSettings` (default 300000). No new persisted graph state. | None — no migration. |
| Live service config | None (local-only tool; no external dashboards/queues). | None — verified by schema + PROJECT constraints. |
| OS-registered state | None. | None. |
| Secrets/env vars | GitHub token (existing `Account` rows / `token.ts`); no new secrets. | None. |
| Build artifacts | Adding `pixi.js`/`pixi-viewport` to `package.json` → `npm install` needed (and in any worktree per CLAUDE.md). | `npm install` after dep add; reinstall in worktrees. |

**Schema-push gate:** NOT triggered. Both `graphStalenessMs` and `enableAiExplanations` already exist on `UserSettings` (verified schema lines 292–293). SETTING-02 is UI + API wiring only.

## Common Pitfalls

### Pitfall 1: Pixi v8 `app.destroy(true)` crashes / context leaks across Fast Refresh
**What goes wrong:** WebGL contexts accumulate ("Too many active WebGL contexts") on Fast Refresh; or `destroy(true)` throws from a null BatchableGraphics / a previously-generated texture.
**Why it happens:** async `init()` resolves after unmount; or destroy runs on a partially-built/edge-case scene (v8 issues #11667, #11694, #10586, #11550).
**How to avoid:** Pattern 1 — AbortController guard, destroy only when init completed, wrap destroy in try/catch, `dynamic({ssr:false})`, pool sprites instead of `Graphics.clear()`. Pin a recent Pixi (`^8.19.0`, past the 8.13.x crash cluster).
**Warning signs:** Console "WebGL context lost"; heap growth on repeated tab-toggle; teardown throwing in dev.

### Pitfall 2: Force-push orphans render as ghost branches (D-08…D-10)
**What goes wrong:** Rewritten-history commits (`unreachable=true`) clutter the graph or, if shown by default, mislead.
**Why it happens:** SUMMARY pitfall #2. `Commit.unreachable` + `Position.unreachable` carry the flag.
**How to avoid:** Default-hidden; ephemeral toolbar toggle (resets each visit, D-08); ghosted+dashed rendering (D-09); still clickable (D-10). Filter `positions`/`edges` on `unreachable` before culling.
**Warning signs:** Toggle state persisting across visits; unreachable strokes drawn solid.

### Pitfall 3: Redraw storm on pan/zoom → jank at 2k+ commits (GRAPH-14)
**What goes wrong:** FPS collapses when panning a large history.
**Why it happens:** Recreating display objects each frame; too many live objects; text rendered as `Text` not `BitmapText`.
**How to avoid:** Pattern 2 (culling + pooling ≤500), semantic zoom (D-17) to drop chips/avatars/badges below a zoom threshold, imperative scene mutation, sprite atlas for dots.
**Warning signs:** GC pauses on pan; draw-call count scaling with total commits not visible commits.

### Pitfall 4: Drawer expects a changed-file LIST that isn't stored (DRAWER-02)
**What goes wrong:** Planner assumes `Commit` has per-file rows; it doesn't.
**Why it happens:** Schema stores aggregate stats (`additions`/`deletions`/`changedFiles`) but no `CommitFile` table. `GitHubCommit.files[]` exists only transiently in the sync DTO.
**How to avoid:** Fetch the file list on drawer-open via GitHub REST `/repos/{owner}/{repo}/commits/{sha}` (returns `files[]` with `filename`/status/additions/deletions), through the existing cached client. Show a skeleton in the drawer's file section while it loads. Link each file to the v1.1 file viewer (DRAWER-09).
**Warning signs:** A plan proposing a schema migration for file rows (out of scope) or reading a nonexistent column.

### Pitfall 5: jsdom can't render WebGL / Canvas2D color parsing (validation)
**What goes wrong:** Unit tests for the renderer or the Canvas2D oklch trick fail under Vitest jsdom.
**Why it happens:** jsdom has no WebGL and limited Canvas2D color normalization.
**How to avoid:** Keep unit tests on pure logic (culling math, layout×spacing mapping, URL state, semantic-zoom threshold, `types`/`domains` JSON parsing). Use `culori` (importable, deterministic) for color-conversion unit tests; validate the browser Canvas2D path in Playwright/manual UAT. Canvas/WebGL behavior is Playwright/manual only (see Validation Architecture).

### Pitfall 6: The "Commits" tab referenced by D-01 is not in the tab bar
**What goes wrong:** D-01 says "right after Commits" but `layout.tsx`'s `tabs` array (Overview, Code, Issues, Pull Requests, Actions) has **no Commits entry**, though a `commits/` route exists.
**How to avoid:** See Open Q1 — planner must reconcile: add a Commits tab (route exists) then Graph after it, or place Graph in the intended position. Do not silently drop D-01's ordering intent.

## Code Examples

### Curved merge stroke from a Phase 23 Edge (GRAPH-03)
```typescript
// Source: Pixi v8 Graphics API (pixijs.com/8.x/guides/components/graphics)  [CITED]
// edge: { fromLane, toLane, childSha, parentSha, parentIndex }
const { laneWidth, rowHeight, laneGutter, edgeStrokeWidth } = LAYOUT_SPACING;
const x = (lane: number) => laneGutter + lane * laneWidth;
const y = (row: number) => row * rowHeight;
const cx1 = x(edge.fromLane), cy1 = y(childRow);
const px2 = x(edge.toLane),  py2 = y(parentRow);
const g = new Graphics();
g.moveTo(cx1, cy1)
 .bezierCurveTo(cx1, (cy1 + py2) / 2, px2, (cy1 + py2) / 2, px2, py2)
 .stroke({ width: edgeStrokeWidth, color: laneColors[edge.toLane % 5],
           alpha: isUnreachable ? 0.35 : 1 });   // D-09 ghosting
// unreachable → dashed: draw as short segments, or use a dashed-line helper.
```

### Lane-colored dot (pooled sprite, tintable) (GRAPH-03/GRAPH-11)
```typescript
// One shared white circle texture; tint per lane so theme re-color is a .tint set (D-11/D-12).
const dot = pool.acquire();          // Sprite with the shared circle texture
dot.position.set(x(pos.laneIdx), y(pos.row));
dot.tint = laneColors[pos.laneIdx % 5];
dot.alpha = pos.unreachable ? 0.35 : 1;
dot.eventMode = "static";            // v8 interaction (replaces v7 `interactive`)
dot.on("pointertap", () => setC(pos.sha));   // opens drawer + writes ?c=
dot.on("pointerover", (e) => showTooltip(e.global, pos.sha));
```

### pixi-viewport wiring + cull hook (GRAPH-04/05)
```typescript
// Source: pixi-viewport README (davidfig/pixi-viewport), v8 events surface  [CITED]
const viewport = new Viewport({
  screenWidth: app.screen.width, screenHeight: app.screen.height,
  worldWidth: laneGutter*2 + laneCount*laneWidth,
  worldHeight: rowCount*rowHeight,
  events: app.renderer.events,          // v8: pass the renderer EventSystem
});
app.stage.addChild(viewport);
viewport.drag().pinch().wheel().decelerate().clampZoom({ minScale: 0.05, maxScale: 4 });
viewport.on("moved", recull);
viewport.on("zoomed", () => { recull(); applySemanticZoom(viewport.scale.x); }); // D-17
```

### SETTING-02 wiring (append to existing `/api/settings/sync`)
```typescript
// GET: add graphStalenessMs to the JSON response
graphStalenessMs: settings?.graphStalenessMs ?? 300000,
// PUT: validate + assign (mirror aiDailyCapCents style)
if (typeof body.graphStalenessMs === "number" && Number.isInteger(body.graphStalenessMs)
    && body.graphStalenessMs >= 0) {
  update.graphStalenessMs = body.graphStalenessMs;
}
// settings-client.tsx: new card mirroring GitHubSyncCard — select of presets
// (e.g. 1m/5m/15m/1h/Never=0), fetch("/api/settings/sync") GET + PUT.
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Pixi v7 `new Application(options)` sync | v8 `new Application()` + `await app.init(options)` | Pixi v8.0 | Init is async → AbortController guard needed (GRAPH-13). |
| v7 `BaseTexture` | v8 `TextureSource` | Pixi v8.0 | destroy option is `textureSource: true` (matches GRAPH-13 text). |
| v7 `Graphics().beginFill().drawCircle().endFill()` | v8 chainable `.circle().fill()` / `.stroke({width,color})` | Pixi v8.0 | Code examples use v8 API. |
| v7 `interactive = true` | v8 `eventMode = "static"` | Pixi v8.0 | Use `eventMode` + `pointertap` for clicks. |
| former Phase 19 `@pixi/react` | vanilla Pixi (D-15) | this phase | Drop the reconciler dependency; imperative lifecycle. |

**Deprecated/outdated:**
- `@pixi/react` for this phase — superseded by D-15.
- SUMMARY's install line (lists `@pixi/react@^8.0.5`) — superseded by D-15; do NOT install it.
- GRAPH-01's `/repo/...` URL prefix — superseded by the current `/{owner}/{repo}/...` route structure (Discretion note).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Canvas2D `fillStyle` round-trip normalizes `oklch(...)` → `#rrggbb` in target browsers | Pattern 3 | LOW — if a browser returns oklch/rgb() form, fall back to `culori` (already the documented alternative). Verify in UAT across the 6 themes. |
| A2 | `avatars.githubusercontent.com?s=32` serves CORS headers permitting WebGL texture upload | Pattern 4 | LOW — GitHub avatars are CORS-open; if a specific host blocks, initials fallback already covers it. |
| A3 | `Branch.isDefault` maps to `laneIdx 0` from Phase 23 layout (GRAPH-08) | Requirements table | MEDIUM — confirm with a Phase 23 fixture read; if not guaranteed, the renderer may need to pin default-branch lane. Planner should add a verification task. |
| A4 | Phase 23 `edges` include enough row info (or positions are joinable by sha) to place bezier endpoints | Code Examples | LOW — `Edge` has `fromLane`/`toLane`; child/parent rows come from `positions` keyed by sha. Confirm join in D.1. |
| A5 | `<NuqsAdapter>` already wraps the viewer route tree | Pattern 5 | LOW — 6 existing consumers imply it's at app root; verify the graph route is inside it. |
| A6 | Default staleness UX uses the existing `shouldAutoSync` helper (`sync/auto-trigger.ts`) for the D-04 gate | Architecture | LOW — helper exists; confirm its signature reads `graphStalenessMs`. |

## Open Questions

1. **Commits tab placement (D-01 vs. actual tab bar).**
   - What we know: `commits/` route exists; `layout.tsx` `tabs` array does NOT list Commits (lists Overview, Code, Issues, Pull Requests, Actions).
   - What's unclear: whether to also surface a Commits tab or just insert Graph.
   - Recommendation: Planner adds a **Commits** tab entry (route exists) immediately followed by **Graph**, honoring D-01's ordering; or, if the omission is intentional, place Graph after Pull Requests and note the deviation. Add a `checkpoint:human-verify` on tab ordering.

2. **Drawer changed-file list source (DRAWER-02).**
   - What we know: `Commit` stores aggregate stats only; no `CommitFile` table; `files[]` exists only in the transient sync DTO.
   - What's unclear: fetch-on-open vs. any cached surface.
   - Recommendation: Fetch `/repos/{owner}/{repo}/commits/{sha}` on drawer-open via the existing cached GitHub client; render a file-section skeleton; link files to the v1.1 file viewer (DRAWER-09). Do NOT add a migration.

3. **oklch→hex utility choice (Discretion).**
   - What we know: Canvas2D trick is zero-dep and browser-exact but unreliable under jsdom; `culori` is testable but a new dep.
   - Recommendation: Canvas2D in the browser; if color-conversion unit tests are desired, add `culori` (dev/test) — otherwise validate color output in Playwright/manual UAT.

4. **`?c={sha}` + drawer-open-on-load timing.**
   - What we know: nuqs gives the param synchronously on mount.
   - Recommendation: open the drawer in an effect keyed on `c`; guard against opening before graph data resolves (show drawer with a loading state if the commit isn't in the initial slice).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| WebGL2-capable browser | Pixi canvas | ✓ (dev target: desktop Chrome) | — | Pixi auto-falls to WebGL1; WebGPU deferred to v0.4 |
| Next.js dev server (port 6809) | RSC + API routes | ✓ | next 16.1.6 | — |
| Prisma + libsql (dev.db) | graph data reads | ✓ | @prisma/client 7.4.1 | — |
| Existing sync endpoints | GRAPH-02/D-04/D-07 | ✓ | in-repo | — |
| Python AI Scout agent | classification data (already persisted) | ✓ (data exists) | — | Graph reads persisted `CommitClassification`; agent not needed at render time |
| GitHub API (avatars, `/commits/{sha}` files) | GRAPH-09, DRAWER-02 | ✓ (token in `Account`) | — | initials fallback for avatars; file-list section shows error if fetch fails |
| Playwright (Chromium) | e2e for tab nav / drawer / URL state | ✓ | @playwright/test 1.58.2 | — |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** avatar host / commit-file fetch — degrade gracefully (initials / error state), not blocking.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest `^4.1.0` (unit) + Playwright `^1.58.2` (e2e) |
| Config file | `vitest.config.ts` (jsdom default, `fileParallelism:false`, setup `src/__tests__/setup.ts`); `playwright.config.ts` (chromium, baseURL `http://localhost:6809`) |
| Quick run command | `npx vitest run src/components/graph` (or the specific new test file) |
| Full suite command | `npm test` (vitest run) + `npm run test:e2e` (playwright) |

> **Renderer testability boundary:** jsdom has no WebGL and limited Canvas2D. Unit-test **pure logic only**; WebGL/canvas behavior is Playwright + manual/UAT. Node-env tests (API routes) use the `// @vitest-environment node` pragma per project convention.

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| GRAPH-05 | Culling keeps ≤500 objects for row window | unit | `npx vitest run src/components/graph/use-viewport-cull.test.ts` | ❌ Wave 0 |
| GRAPH-03 | positions/edges × LAYOUT_SPACING → pixel coords | unit | `npx vitest run src/components/graph/use-graph-layout.test.ts` | ❌ Wave 0 |
| GRAPH-11 | oklch→hex conversion + lane mod-5 cycling | unit (culori) | `npx vitest run src/components/graph/theme-colors.test.ts` | ❌ Wave 0 |
| GRAPH-17/D-17 | semantic-zoom threshold decides chip visibility | unit | `npx vitest run src/components/graph/semantic-zoom.test.ts` | ❌ Wave 0 |
| GRAPH-10/DRAWER-03 | parse `types`/`domains` JSON → badge set | unit | `npx vitest run src/components/graph/badges.test.ts` | ❌ Wave 0 |
| DRAWER-06 | `?c={sha}` write + open-on-load | unit (nuqs mock) + e2e | `npm run test:e2e -- graph-drawer.spec.ts` | ❌ Wave 0 |
| SETTING-02 | `/api/settings/sync` GET/PUT graphStalenessMs | unit (node env) | `npx vitest run src/app/api/settings/sync/__tests__` | ⚠️ extend existing |
| GRAPH-01 | Graph tab navigable in viewer | e2e | `npm run test:e2e -- graph-nav.spec.ts` | ❌ Wave 0 |
| GRAPH-04/13/14 | pan/zoom, leak-free, perf | manual/UAT | — (WebGL; not automatable in jsdom) | manual |
| GRAPH-09/15, DRAWER-08 | avatars, tooltips (visual) | manual/Playwright-visual | `npm run test:e2e` (screenshot) | manual |
| DRAWER-04/05 | copy-SHA, Esc close | e2e | `npm run test:e2e -- graph-drawer.spec.ts` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run <the-touched-test-file>` (fast, single file; suite runs single-fork so keep scope tight).
- **Per wave merge:** `npm test` (full vitest) + `npm run test:e2e` for UI waves.
- **Phase gate:** full vitest green + Playwright green before `/gsd-verify-work`; then the manual UAT close-out (below).

### Wave 0 Gaps
- [ ] `src/components/graph/use-viewport-cull.test.ts` — GRAPH-05 culling math
- [ ] `src/components/graph/use-graph-layout.test.ts` — GRAPH-03 grid→pixel mapping
- [ ] `src/components/graph/theme-colors.test.ts` — GRAPH-11 conversion + lane cycling (use `culori` for determinism)
- [ ] `src/components/graph/semantic-zoom.test.ts` — D-17 threshold
- [ ] `src/components/graph/badges.test.ts` — GRAPH-10/DRAWER-03 JSON parse
- [ ] `e2e/graph-nav.spec.ts` — GRAPH-01 tab navigation
- [ ] `e2e/graph-drawer.spec.ts` — DRAWER-04/05/06 (copy-SHA, Esc, `?c=` round-trip)
- [ ] Extend `src/app/api/settings/sync/__tests__/route.test.ts` — SETTING-02 graphStalenessMs GET/PUT
- [ ] Framework install: none needed (Vitest + Playwright present)

## Security Domain

> `security_enforcement` not disabled in config → included. This is a read-only, local, single-user rendering surface; attack surface is minimal but non-zero.

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Existing NextAuth `auth()` session gate on every new route/API (mirror `status/route.ts`). |
| V3 Session Management | no (reuses existing) | — |
| V4 Access Control | yes | Every graph/sync/settings read must scope by `session.user.id` + `repo.userId` (existing pattern: `prisma.repo.findFirst({ where: { fullName, userId }})`). |
| V5 Input Validation | yes | `?c={sha}` — validate against `/^[0-9a-f]{7,40}$/` before query; `owner`/`name` path params; `graphStalenessMs` integer ≥0. |
| V6 Cryptography | no | — |
| V7 Error Handling | yes | GRAPH-12 error states must not leak internal errors; status endpoint already returns sanitized `{lastError}`. |

### Known Threat Patterns for Next.js + Pixi + GitHub-data
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Rendering unsanitized commit message/author in HTML overlay/drawer | Tampering/XSS | React auto-escapes; never `dangerouslySetInnerHTML` for commit text; treat `message`/`authorName` as untrusted. |
| `?c={sha}` injection into a Prisma query | Injection | Prisma parameterizes; still validate SHA charset before use. |
| IDOR on another user's repo via crafted `owner/name` | Elevation | Scope every query by `userId` (existing routes already do). |
| Avatar/commit-file fetch to arbitrary URL | SSRF | Only construct URLs from `authorLogin`/`sha`/known repo; never fetch a user-supplied URL. |
| Cost runaway via UAT re-classify (D-20) | DoS/cost | Existing `aiDailyCapCents` cap trips (that's the UAT being validated). |

## Real-Repo UAT Close-Out (deferred Phase 16 & 17 human_needed items, per D-18…D-21)

Enumerated verbatim from `16-VERIFICATION.md` and `17-VERIFICATION.md` frontmatter. The final plan (wave D.4) must run these via `/gsd-verify-work` (D-21), split by risk (D-18): destructive items on a throwaway repo, authentic-history items on a real repo.

**From Phase 16 (`human_verification`):**
1. **WAL active** — Sync a real repo (`POST /api/sync/repo/o/n`); confirm `.db-shm` appears during sync. *(real repo)*
2. **Force-push reconciliation** — Force-push a repo with rewritable history; verify pre-force commits become `unreachable=true`, no rows deleted. *(throwaway repo — D-18)*
3. **Kill mid-sync recovery** — `kill -9` Next.js mid-sync, restart; orphaned `running` SyncJob flips to `failed` (`lastError="server restart"`). *(throwaway repo — D-18)*
4. **Rate-limit / 401 refresh** — Heavy sync → 429 pauses until reset; 401 mid-sync triggers silent refresh; no user-facing error. *(real repo, opportunistic)*
5. **Settings round-trip** — Settings page reads/writes `enableAiExplanations` and `graphStalenessMs`; persists across reloads. **← now buildable this phase (SETTING-02); verify here.**

**From Phase 17 (`human_verification`):**
6. **Classification badges present** — After a repo sync completes, every commit shows a type badge; `CommitClassification` rows exist. *(real repo)* — now visible via GRAPH-10.
7. **Explanations toggle** — Toggle `enableAiExplanations` ON, re-classify (`POST /api/classify/repo/{o}/{n}`), verify commit rows acquire non-null explanation; previously-classified not re-run. *(small repo — D-20)* — surfaces in DRAWER-07.
8. **AISpendIndicator renders** — Log in, navigate dashboard; spend pill shows `AI: $X.XX/$Y.YY`, turns red near cap. *(any repo)*
9. **Daily cap trips (D-20)** — Set `aiDailyCapCents=1`, trigger re-classify on a repo with multiple unclassified commits; `runClassifier` returns `paused:true` reason `daily-cap-reached`; no Python-agent calls. *(small repo, cost cap low — D-20)*

**GRAPH-14 performance UAT (D-19):** Claude picks a ~2–5k-commit public repo (must render smoothly) and a ~10k+ public repo (usable if degraded) at UAT time.

## Sources

### Primary (HIGH confidence)
- npm registry — `pixi.js@8.19.0`, `pixi-viewport@6.0.3` (peerDep `pixi.js >=8`), `culori@4.0.2`, `@pixi-essentials/cull@2.0.0` — versions, downloads, repos, no postinstall, not deprecated (via `npm view` + `gsd-tools package-legitimacy check`).
- Direct file reads: `prisma/schema.prisma` (UserSettings/Commit/CommitClassification/SyncJob), `src/lib/graph/layout/{types,spacing,index}.ts`, `src/app/(viewer)/[owner]/[repo]/layout.tsx`, `src/components/ui/sheet.tsx`, `src/components/providers/theme-provider.tsx`, `src/app/globals.css` (chart tokens), `src/app/api/sync/repo/[owner]/[name]/{route,status/route}.ts`, `src/app/api/settings/sync/route.ts`, `src/app/(dashboard)/settings/settings-client.tsx`, `src/lib/graph/types.ts`, `src/lib/graph/sync/probe.ts`, `package.json`, `vitest.config.ts`, `playwright.config.ts`.
- `.planning/research/SUMMARY.md` (Pitfalls #2/#5), Phase 16/17 `VERIFICATION.md` frontmatter.

### Secondary (MEDIUM confidence)
- PixiJS v8 docs — Application init/destroy, Textures, v8 migration guide, Graphics (pixijs.com/8.x/*, pixijs.download/dev/docs) — CITED for Patterns 1/Code Examples.
- PixiJS GitHub issues #11667, #11694, #10586, #11550 — v8 destroy/leak history (WebSearch).

### Tertiary (LOW confidence)
- Canvas2D `fillStyle` oklch→hex normalization (A1) — training knowledge, browser-verify at UAT.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions + legitimacy verified against npm; pixi-viewport v8 compat confirmed by peerDep.
- Architecture: HIGH — every integration seam verified by direct file read; no schema migration confirmed.
- Pitfalls: HIGH — Pixi v8 destroy/leak issues sourced from official issue tracker; drawer file-list gap confirmed against schema.
- Renderer micro-patterns: MEDIUM — Pixi v8 API from official docs + training; a few tagged ASSUMED for UAT confirmation.

**Research date:** 2026-07-09
**Valid until:** 2026-08-08 (30 days; Pixi v8 is fast-moving — re-check `pixi.js` version and destroy-crash issue status before pinning).
