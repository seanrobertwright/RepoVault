---
phase: 24-gitgowen-graph-ui
plan: 01
subsystem: ui
tags: [pixi, pixi-viewport, webgl, nextjs, rsc, dynamic-import, prisma, playwright]

# Dependency graph
requires:
  - phase: 23-gitgowen-layout-engine
    provides: "LAYOUT_SPACING / Position / Edge / LayoutResult via the @/lib/graph/layout barrel + persisted CommitLayout grid coords"
provides:
  - "Auth-guarded ownership-scoped RSC route /{owner}/{repo}/graph (GRAPH-01)"
  - "loadGraphData(owner,name,userId) server data seam that scopes every read by userId (T-24-01)"
  - "dynamic({ssr:false}) client-island boundary (graph-client.tsx)"
  - "useGraphLayout pure grid->pixel transform over the Phase 23 barrel"
  - "usePixiApp leak-free Pixi v8 lifecycle across Fast Refresh (GRAPH-13)"
  - "pixi-viewport pan/zoom with clampZoom 0.05-4 (GRAPH-04)"
  - "Commits + Graph viewer tabs (D-01)"
  - "graph-lifecycle e2e no-leak + pan/zoom gate"
affects: [24-02, 24-03, 24-04, 24-05, 24-06, 24-07, gitgowen-graph-ui, drawer]

# Tech tracking
tech-stack:
  added: [pixi.js@^8.19.0, pixi-viewport@^6.0.3]
  patterns:
    - "AbortController-guarded async Application.init + full destroy(true,{children,texture,textureSource}) in try/catch, only when init completed"
    - "RSC auth()+ownership guard before any Prisma read; loadGraphData returns null -> notFound()"
    - "dynamic({ssr:false}) island so RSC never imports Pixi (window/WebGL at module load)"
    - "Renderer-side hook (src/components/graph) consumes the framework-free engine barrel; zero layout logic re-implemented"

key-files:
  created:
    - src/app/(viewer)/[owner]/[repo]/graph/page.tsx
    - src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
    - src/app/(viewer)/[owner]/[repo]/graph/graph-client.tsx
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
    - src/components/graph/use-graph-layout.ts
    - src/components/graph/use-pixi-app.ts
    - e2e/graph-lifecycle.spec.ts
  modified:
    - src/app/(viewer)/[owner]/[repo]/layout.tsx
    - package.json

key-decisions:
  - "Vanilla Pixi v8 (no React reconciler wrapper) per D-15 — direct control of the WebGL lifecycle is what makes GRAPH-13 leak-freedom provable"
  - "server-only marked by convention (a Prisma import cannot bundle client-side), not the server-only npm package, which this repo does not install"
  - "e2e seeds its own repo+commits+CommitLayout via Prisma (global-setup only seeds the user) and runs its file in serial mode to avoid the libsql connection-level deadlock"
  - "Tab placement (human-confirmed): Overview | Code | Commits | Graph | Issues | Pull Requests | Actions"

patterns-established:
  - "Leak-free Pixi v8 mount: usePixiApp(canvasHostRef, onReady) reads onReady through a ref so the mount effect never re-runs and the WebGL context is never churned"
  - "Ownership-scoped graph data seam: every Prisma read carries the resolved repoId that only exists after a userId-scoped findFirst match"

requirements-completed: [GRAPH-01, GRAPH-04, GRAPH-13]

coverage:
  - id: D1
    description: "Auth-guarded ownership-scoped RSC graph route: a crafted/non-owned/missing owner-name cannot leak another user's graph data (GRAPH-01, T-24-01/02)"
    requirement: "GRAPH-01"
    verification:
      - kind: unit
        ref: "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts#loadGraphData ownership scoping (T-24-01)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pure grid->pixel layout seam over the Phase 23 barrel: maps laneIdx/row via LAYOUT_SPACING, sizes the world, sha-joins edges with graceful omission"
    verification:
      - kind: unit
        ref: "src/components/graph/use-graph-layout.test.ts#computeGraphLayout grid->pixel transform"
        status: pass
    human_judgment: false
  - id: D3
    description: "Leak-free Pixi v8 lifecycle across navigate-away-and-back: exactly one live canvas, no WebGL-context-lost warning (GRAPH-13)"
    requirement: "GRAPH-13"
    verification:
      - kind: e2e
        ref: "e2e/graph-lifecycle.spec.ts#mounts exactly one leak-free canvas across navigate-away-and-back cycles"
        status: pass
    human_judgment: false
  - id: D4
    description: "pixi-viewport pan (drag) and zoom (wheel) within the 0.05-4 clamp (GRAPH-04)"
    requirement: "GRAPH-04"
    verification:
      - kind: e2e
        ref: "e2e/graph-lifecycle.spec.ts#pans (drag -> center changes) and zooms (wheel -> scale changes) within clamp"
        status: pass
    human_judgment: false
  - id: D5
    description: "Commits then Graph viewer tabs (Graph directly after Commits, D-01) with correct routing and active-state highlighting"
    verification:
      - kind: manual_procedural
        ref: "Task 4 checkpoint:human-verify — tab placement + routing confirmed in running app"
        status: pass
    human_judgment: true
    rationale: "Tab-bar placement/ordering and visual active-state highlighting are a human judgment (Commits tab did not exist before this plan); confirmed via the blocking-human checkpoint."

# Metrics
duration: 15min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 01: GitGowen Graph Canvas Foundation Summary

**Auth-guarded ownership-scoped `/{owner}/{repo}/graph` RSC route handing Phase 23 layout to a `dynamic({ssr:false})` vanilla Pixi.js v8 island that mounts a leak-free, pan/zoomable pixi-viewport stage — the WebGL-lifecycle foundation every downstream 24-NN plan builds on.**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-07-10T06:11:00Z
- **Completed:** 2026-07-10T06:26:00Z
- **Tasks:** 4 (3 autonomous + 1 human-verify checkpoint)
- **Files modified:** 12 (10 created, 2 modified)

## Accomplishments
- Leak-free Pixi v8 Application lifecycle (`usePixiApp`): AbortController-guarded `init` + full `destroy(true,{children,texture,textureSource})` in try/catch, destroying only when init completed — proven leak-free across 4 navigate-away-and-back cycles with a single canvas and no context-lost warning (GRAPH-13, the plan's headline risk).
- Auth-guarded, ownership-scoped RSC route (GRAPH-01/T-24-01/T-24-02): `auth()` + `redirect("/login")` before any read; `loadGraphData` scopes every Prisma read by `userId` and returns `null` -> `notFound()` for crafted/non-owned/missing repos — proven by a node-env unit test.
- pixi-viewport pan/zoom with `drag().pinch().wheel().decelerate().clampZoom({0.05,4})` (GRAPH-04), on a transparent canvas (backgroundAlpha 0) so the contained D-03 card chrome shows through.
- Pure `useGraphLayout` seam over the `@/lib/graph/layout` barrel — grid->pixel via `LAYOUT_SPACING`, world sizing, sha-joined edge endpoints with graceful omission, `unreachable` flag preserved (D-08…D-10). Zero layout logic re-implemented; no Pixi/React under `src/lib/graph/layout/`.
- Commits + Graph viewer tabs inserted after Code (human-confirmed placement, D-01), with disjoint `/commits` and `/graph` prefixes so neither lights the other (D-02).

## Task Commits

1. **Task 1: Install Pixi deps + auth-guarded ownership-scoped RSC route** - `3ea302b` (feat)
2. **Task 2: Client-island boundary + pure layout seam (useGraphLayout)** - `4343841` (feat)
3. **Task 3: Leak-free Pixi v8 lifecycle (usePixiApp) + pixi-viewport pan/zoom** - `18ffbf3` (feat)
4. **Task 4: Reconcile viewer tabs — Commits then Graph (D-01)** - `63cb419` (feat)

_Task 1 and Task 2 were TDD (test + impl committed together per task). No plan-level TDD gate mode was active._

## Files Created/Modified
- `src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts` - Ownership-scoped server data seam; returns a LayoutResult-shaped DTO (T-24-01).
- `src/app/(viewer)/[owner]/[repo]/graph/page.tsx` - Auth-guarded RSC route; `notFound()` on null (GRAPH-01).
- `src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts` - Node-env ownership-scoping proof.
- `src/app/(viewer)/[owner]/[repo]/graph/graph-client.tsx` - `dynamic({ssr:false})` island boundary.
- `src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx` - Contained canvas shell + Viewport mount (D-03).
- `src/components/graph/use-graph-layout.ts` - Pure grid->pixel transform + `useGraphLayout` hook.
- `src/components/graph/use-graph-layout.test.ts` - Transform + world-sizing + edge-join unit test.
- `src/components/graph/use-pixi-app.ts` - Leak-free Pixi v8 lifecycle (GRAPH-13).
- `e2e/graph-lifecycle.spec.ts` - No-leak + pan/zoom Playwright gate (self-seeds its repo).
- `src/app/(viewer)/[owner]/[repo]/layout.tsx` - Added Commits + Graph tabs (D-01).
- `package.json` / `package-lock.json` - Added pixi.js@^8.19.0, pixi-viewport@^6.0.3.

## Decisions Made
- Vanilla Pixi v8 over a React-reconciler wrapper (D-15) — direct lifecycle control is what makes GRAPH-13 provable.
- `server-only` marked by convention (Prisma import prevents client bundling) rather than the `server-only` npm package, which this repo does not install (see Deviations).
- e2e self-seeds its repo/commits/CommitLayout and runs in serial mode to avoid the documented libsql connection-level deadlock (see Deviations).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `server-only` package not installed — used the repo's comment convention**
- **Found during:** Task 1 (graph-data.ts)
- **Issue:** The plan's data seam used `import "server-only"`, but that package is not a dependency; the node-env test failed to resolve it.
- **Fix:** Replaced the import with an explanatory comment — the `@/lib/prisma` import already prevents client bundling (Prisma has no browser build), matching the existing repo convention (no file uses the `server-only` package).
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
- **Verification:** `npx vitest run graph-data.test` — 4/4 pass.
- **Committed in:** 3ea302b (Task 1 commit)

**2. [Rule 2 - Missing Critical] e2e needed a seeded repo + serial execution to run at all**
- **Found during:** Task 3 (graph-lifecycle.spec.ts)
- **Issue:** The graph route returns `notFound()` unless the session user OWNS the repo, but `e2e/global-setup.ts` seeds only the test user — no repo exists for the canvas to mount. Additionally, Playwright's default parallel workers each ran `beforeAll`, seeding the shared libsql dev.db concurrently and deadlocking (Operation timed out).
- **Fix:** Added a self-contained Prisma seed (repo + 3 commits + CommitLayout + a parent edge) in the spec's `beforeAll` with matching `afterAll` cleanup (mirroring `e2e/auth-setup.ts`), and set `test.describe.configure({ mode: "serial" })` so the file's tests share one worker — the same rationale behind vitest's `fileParallelism:false`.
- **Files modified:** e2e/graph-lifecycle.spec.ts
- **Verification:** `npx playwright test e2e/graph-lifecycle.spec.ts` — 2/2 pass (with and without an explicit `--workers` flag).
- **Committed in:** 18ffbf3 (Task 3 commit)

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 missing-critical test infra)
**Impact on plan:** Both were necessary to make the declared verifications runnable; no scope creep and no change to production behavior. Only `e2e/graph-lifecycle.spec.ts` (a declared file) gained the seed/serial config — `global-setup.ts`/`auth-setup.ts` were left untouched.

## Issues Encountered
- First e2e run failed on the parallel-worker libsql deadlock; resolved via serial mode (documented as Deviation 2). All other verifications passed on first attempt.

## Known Stubs
None that block the plan goal. `CommitGraphPanel` intentionally draws NO scene primitives (dots/edges/chips) — that is the explicit scope boundary of this plan (an empty, leak-free, pan/zoomable stage); downstream 24-NN plans populate the scene using the `layout` (positions/edges/world dims) this component already derives.

## Threat Flags
None — no security surface beyond the plan's `<threat_model>`. `?c={sha}` is not consumed here (deferred to the drawer plan with SHA validation, per T-24-03).

## User Setup Required
None - no external service configuration required. Both added deps cleared the RESEARCH Package Legitimacy Audit (verdict OK, postinstall null).

## Next Phase Readiness
- The Pixi Application + pixi-viewport are proven leak-free and pan/zoomable — downstream plans mount scene primitives inside them.
- `useGraphLayout` already exposes `nodes` (pixel positions + `unreachable`), resolved `edges` (endpoints), and `worldWidth`/`worldHeight` for the renderer.
- `loadGraphData`'s DTO carries positions/edges/laneCount; extend the `select` as later plans need more Commit fields (author, message, refs) — keep the `userId`/`repoId` scoping intact.

## Self-Check: PASSED

All 10 created files exist on disk; all 5 commits (3ea302b, 4343841, 18ffbf3, 63cb419, 2f0ec35) are present in the git log.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
