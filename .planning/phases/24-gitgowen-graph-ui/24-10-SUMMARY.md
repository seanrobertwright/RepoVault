---
phase: 24-gitgowen-graph-ui
plan: 10
subsystem: ui
tags: [pixi, canvas2d, oklch, theme-colors, avatars, badges, graph]

# Dependency graph
requires:
  - phase: 24-gitgowen-graph-ui
    provides: "24-03 lane-colored pooled dots + 24-09 layout-pipeline fix (graph renders 9 commits) + theme-colors/avatars/badge-palette modules"
provides:
  - "Robust oklch/hsl/rgb/named CSS color -> Pixi tint conversion via a Canvas2D getImageData pixel read (kills the colorless-gray canvas)"
  - "Single-source exported AVATAR_RADIUS (10) shared by scene/avatars and the panel — separated, non-crowded avatar rings"
  - "typedCommitCount badge-visibility diagnostic + data-graph-typed-commits / data-graph-badges host attributes for UAT root-cause"
affects: [gitgowen-graph-ui, graph-uat, theme-switching]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "CSS-color -> tint resolution by painting a 1x1 Canvas2D pixel and reading getImageData (any valid CSS color, not just #rrggbb)"
    - "Host data-* diagnostic attributes mirroring the data-graph-scale/center e2e hooks so UAT reads scene facts without WebGL introspection"

key-files:
  created: []
  modified:
    - src/components/graph/theme-colors.ts
    - src/components/graph/theme-colors.test.ts
    - src/components/graph/scene/avatars.ts
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
    - src/components/graph/scene/badge-palette.ts
    - src/components/graph/scene/badge-palette.test.ts

key-decisions:
  - "Replaced the fillStyle string round-trip (never serialized oklch() to #rrggbb -> everything fell to 0x808080 gray) with a getImageData 1x1 pixel read; kept the #rrggbb fast-path, sentinel invalid-token guard, signature, callers, and FALLBACK_LANE_COLOR."
  - "Fixed avatar crowding by shrinking AVATAR_RADIUS 16->10 (a local constant) rather than raising the semantic-zoom reveal threshold, which would also suppress badges and mutate the D-17 zoom contract."
  - "Badge non-render is a DATA condition (empty types), not a render bug — added a diagnostic (helper + host attrs), did NOT rewrite the badge system."

patterns-established:
  - "getImageData pixel-read CSS-color resolution — browser-only, jsdom returns null 2d context so the branch stays UAT-verified."
  - "Single-source exported layout constants consumed across scene + panel to prevent two-constant drift."

requirements-completed: [GRAPH-09, GRAPH-10, GRAPH-11]

coverage:
  - id: D1
    description: "cssColorToNumber resolves oklch/hsl/rgb/named CSS colors to a real tint via Canvas2D getImageData; #rrggbb fast-path + NaN-proof fallback + signature/callers preserved (GAP 1, colorless canvas)."
    requirement: "GRAPH-11"
    verification:
      - kind: unit
        ref: "src/components/graph/theme-colors.test.ts#cssColorToNumber hex fast-path (jsdom-safe)"
        status: pass
      - kind: manual_procedural
        ref: "24-UAT Lane A re-test #3: canvas renders in theme lane colors across all 6 synthwave themes (oklch path is browser-only; jsdom has no 2d context)"
        status: unknown
    human_judgment: true
    rationale: "The oklch->tint conversion branch is unreachable in jsdom (null 2d context); only a real browser proves the canvas renders in theme colors instead of gray. Unit tests cover the hex fast-path + fallback only."
  - id: D2
    description: "AVATAR_RADIUS is a single exported source (10, 20px diameter) consumed by both scene/avatars and the panel; avatar rings no longer tile edge-to-edge (GAP 2)."
    requirement: "GRAPH-09"
    verification:
      - kind: unit
        ref: "npx vitest run src/components/graph (103 pass) + npx tsc --noEmit clean + import assertion in CommitGraphPanel.tsx"
        status: pass
      - kind: manual_procedural
        ref: "24-UAT Lane A re-test #3: avatar rings are separated with a visible vertical gap, not an overlapping column"
        status: unknown
    human_judgment: true
    rationale: "Ring separation is a visual property of the WebGL scene at default zoom; only human UAT on the live canvas can confirm no overlap."
  - id: D3
    description: "typedCommitCount helper (unit-tested) + data-graph-typed-commits / data-graph-badges host attributes let UAT distinguish a classification-data cause from a render defect for missing badges (GAP 3)."
    requirement: "GRAPH-10"
    verification:
      - kind: unit
        ref: "src/components/graph/scene/badge-palette.test.ts#typedCommitCount (badge-visibility diagnostic, GRAPH-10)"
        status: pass
      - kind: manual_procedural
        ref: "24-UAT Lane A re-test #3: read data-graph-typed-commits/data-graph-badges on [data-testid=graph-viewport]; orchestrator confirmed all 9 CommitClassification rows have types='[]' so typed-commits is expected to be 0 (data cause, not render bug)"
        status: unknown
    human_judgment: true
    rationale: "The diagnostic's purpose is to let a human read the live host attributes and decide data-cause vs render-defect; the decision itself is human judgment."

# Metrics
duration: 8min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 10: GitGowen Visual-Rendering Gap Closure Summary

**Fixed the colorless GitGowen canvas by resolving oklch lane colors through a Canvas2D getImageData pixel read, de-crowded avatars via a single-source AVATAR_RADIUS=10, and added a unit-tested badge-visibility diagnostic surfaced on the canvas host.**

## Performance

- **Duration:** 8 min
- **Started:** 2026-07-10T15:54:51Z
- **Completed:** 2026-07-10T16:02:29Z
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments
- GAP 1 (primary): `cssColorToNumber` now paints any valid CSS color (`oklch`/`hsl`/`rgb`/named) into a 1×1 Canvas2D surface and reads the pixel back via `getImageData`, returning a real tint. The old `fillStyle` string round-trip never serialized `oklch()` back to `#rrggbb`, so every lane/chip/avatar-ring color fell to the `0x808080` gray fallback. The `#rrggbb` fast-path, sentinel invalid-token guard, signature, both callers, and `FALLBACK_LANE_COLOR` are preserved (never NaN).
- GAP 2: `AVATAR_RADIUS` reduced 16→10 (20px diameter on a 32px row ⇒ ~10px vertical gap) and exported from `scene/avatars.ts` as the single source of truth; the panel imports it and its duplicate local literal was removed. `LAYOUT_SPACING`, the `?s=32` avatar request, and the semantic-zoom bands are untouched.
- GAP 3: Added the pure `typedCommitCount` helper (unit-tested) plus `data-graph-typed-commits` (set once per scene mount) and `data-graph-badges` (badges drawn in the visible-row window) host attributes, mirroring the existing `data-graph-scale`/`data-graph-center` e2e hooks. No change to the badge palette, geometry, or zoom gate.

## Task Commits

Each task was committed atomically:

1. **Task 1: Robust oklch→tint via Canvas2D getImageData pixel read** - `d603164` (fix)
2. **Task 2: Shrink avatars to a single-source radius so rings do not crowd** - `d06eb36` (fix)
3. **Task 3: Badge visibility diagnostic + typedCommitCount helper** - `6778b76` (feat)

**Plan metadata:** _(this commit)_ (docs: complete plan)

## Files Created/Modified
- `src/components/graph/theme-colors.ts` - `cssColorToNumber` now delegates non-hex input to `pixelColorViaCanvas` (getImageData 1×1 read); JSDoc updated.
- `src/components/graph/theme-colors.test.ts` - Top comment updated to the getImageData browser-only path; jsdom-safe tests kept green.
- `src/components/graph/scene/avatars.ts` - `AVATAR_RADIUS` exported and set to 10; initials `fontSize` 12→10; doc comment updated.
- `src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx` - Removed duplicate `AVATAR_RADIUS`, imports the exported value; sets `data-graph-typed-commits` once and `data-graph-badges` per window; added `data.commitMeta` to the scene-effect deps.
- `src/components/graph/scene/badge-palette.ts` - Added the pure `typedCommitCount(meta)` diagnostic helper.
- `src/components/graph/scene/badge-palette.test.ts` - Added `typedCommitCount` unit tests (mixed usable/empty/null → count).

## Decisions Made
- Shrinking `AVATAR_RADIUS` (a local constant) was chosen over raising the semantic-zoom reveal threshold: the latter gates avatars AND badges together, so it would suppress badges (harmful to GAP 3) and mutate the D-17/UI-SPEC zoom contract. Shrinking also widens the horizontal gap to the badge column.
- Badge absence was treated as a data condition (empty `types`), confirmed by the orchestrator against the live dev.db (all 9 CommitClassification rows have `types="[]"`). The badge render path was left unchanged; only a diagnostic was added.

## Deviations from Plan
None - plan executed exactly as written. (The `react-hooks/exhaustive-deps` warning introduced by the new `typedCommitCount(data.commitMeta)` reference was resolved by adding `data.commitMeta` to the existing scene-effect dependency array — a mechanical correctness fix consistent with the plan's single-source diagnostic intent, not a scope change.)

## Issues Encountered
- Adding the direct `data.commitMeta` reference to the scene-build effect surfaced an `exhaustive-deps` lint warning (the effect previously only referenced the derived `metaBySha`). Resolved by adding `data.commitMeta` to the dependency array; eslint and tsc are clean.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Code-side gap closure complete; requires UAT re-check (Lane A re-test #3) in a real browser to confirm: (1) the canvas renders in theme lane colors across all 6 synthwave themes, (2) avatar rings are visibly separated, and (3) `data-graph-typed-commits`/`data-graph-badges` on `[data-testid="graph-viewport"]` report the expected values (typed-commits=0 for the throwaway repo ⇒ badges correctly hidden as a data cause).

## Self-Check: PASSED

All 4 modified source files present; SUMMARY.md present; all 3 task commits (d603164, d06eb36, 6778b76) exist in git history. `npx tsc --noEmit` clean; `npx vitest run src/components/graph` green (103 tests); eslint clean on all changed files.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
