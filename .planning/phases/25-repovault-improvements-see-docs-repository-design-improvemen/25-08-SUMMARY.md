---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 08
subsystem: ui
tags: [tailwind, css-grid, h-full, dashboard, repo-card, dnd, equal-height, regression-guard]

# Dependency graph
requires:
  - phase: 25-repovault-improvements (25-03)
    provides: "RepoCard component-level equal-height mechanism (h-full root + inner h-full + mt-auto footer) — correct but never wired through the dashboard wrapper chain"
provides:
  - "D-06 equal-height restored on the real dashboard render path: h-full wired through both intermediate wrappers (grid item + DraggableRepoCard root)"
  - "Source-level re-removal regression guard (repo-card-height-chain.test.ts) that fails if either wrapper's h-full is removed again"
affects: [dashboard, repo-card, gitgowen-graph-ui]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Definite-height CSS chain: every wrapper between a stretched CSS grid item and an h-full card must itself carry h-full or height:100% resolves against an auto-height parent and the card shrink-wraps"
    - "Source-string regression guard (fs-read + .toContain, no jsdom) for CSS-layout invariants jsdom cannot verify"

key-files:
  created:
    - src/components/dnd/repo-card-height-chain.test.ts
  modified:
    - src/app/(dashboard)/dashboard-client.tsx
    - src/components/dnd/draggable-repo-card.tsx

key-decisions:
  - "Two Tailwind className-only edits (add h-full to the two dashboard wrappers) — no data/props/drag-logic/schema/routing change; repo-card.tsx left untouched (its 25-03 h-full/mt-auto is the intended mechanism)"
  - "Regression guard is a pure fs-read string assertion, NOT a jsdom render — jsdom does no layout so it cannot detect a broken height:100% chain (which is why 25-03's class-presence tests passed while cards still shrink-wrapped); visual equal-height stays a human-UAT check"

patterns-established:
  - "Wrapper-chain h-full propagation: grid item (stretched) -> dashboard-client grid-item wrapper h-full -> DraggableRepoCard root h-full -> RepoCard h-full + mt-auto footer"

requirements-completed: []

coverage:
  - id: D1
    description: "Both dashboard wrappers between the CSS grid item and the h-full RepoCard now carry h-full, so the stretched grid-track height propagates unbroken and repo cards in a row are equal height (D-06)"
    verification:
      - kind: unit
        ref: "src/components/dnd/repo-card-height-chain.test.ts#dashboard repo-card equal-height wrapper chain (D-06)"
        status: pass
      - kind: other
        ref: "grep gate: 'relative group/card h-full' x1 in dashboard-client.tsx; 'h-full' x1 in draggable-repo-card.tsx; 'h-full' >=2 in repo-card.tsx (untouched)"
        status: pass
    human_judgment: true
    rationale: "jsdom/grep cannot verify rendered layout — visual equal-height across a dashboard row (varied description lengths) is confirmed only by human UAT (25-UAT Test 6), which also re-confirms drag-to-project and viewer-click still work after the wrapper change"

# Metrics
duration: ~9min
completed: 2026-07-10
status: complete
---

# Phase 25 Plan 08: Equal-Height Repo Cards (D-06) Summary

**Wired `h-full` through the two dashboard wrappers (grid-item div + DraggableRepoCard root) so the stretched CSS grid-track height reaches RepoCard's existing `h-full` + `mt-auto` footer, restoring equal-height cards on the real dashboard render path; plus a source-level re-removal regression guard.**

## Performance

- **Duration:** ~9 min
- **Started:** 2026-07-10T21:52:19Z
- **Completed:** 2026-07-10T22:01Z
- **Tasks:** 2
- **Files modified:** 3 (2 edited, 1 created)

## Accomplishments
- Closed 25-UAT Test 6 (D-06): the definite-height chain from the stretched grid item to RepoCard's `h-full`/`mt-auto` footer is now unbroken, so cards in a dashboard row equalize height regardless of description/tag/footer length.
- Fixed the exact 25-03 wiring gap identified in `.planning/debug/repo-card-unequal-height.md`: `dashboard-client.tsx:543` grid-item wrapper and `draggable-repo-card.tsx:52` root wrapper each now carry `h-full` (the latter file previously had zero `h-full`).
- Added a cheap, render-free regression guard that fails loudly if either wrapper's `h-full` is removed again — and documents that visual equal-height is a human-UAT check, not a jsdom one.
- Kept `repo-card.tsx` untouched (scope fence — its two `h-full` occurrences remain intact).

## Task Commits

Each task was committed atomically (main working tree, hooks enabled, no --no-verify):

1. **Task 1: Wire h-full through the two dashboard wrappers (D-06)** - `45df5a9` (fix)
2. **Task 2: Source-level regression guard asserting both wrappers keep h-full** - `64edcb7` (test)

**Plan metadata:** (this SUMMARY + STATE.md + ROADMAP.md) — final docs commit.

## Files Created/Modified
- `src/app/(dashboard)/dashboard-client.tsx` - grid-item wrapper className `relative group/card` → `relative group/card h-full`
- `src/components/dnd/draggable-repo-card.tsx` - root wrapper className template prepended with a leading `h-full ` (drag/opacity/hover-shadow/`${className ?? ""}` interpolation and all dnd wiring unchanged)
- `src/components/dnd/repo-card-height-chain.test.ts` - NEW: pure fs-read + `.toContain` regression guard (asserts `h-full ${isDragging` in draggable source and `relative group/card h-full` in dashboard source); explicit comment that jsdom cannot detect a broken height chain

## Decisions Made
- Presentation-only Tailwind fix, no data/props/drag-logic/schema/routing change — exactly per the pre-diagnosed root cause; did not re-diagnose.
- `repo-card.tsx` deliberately not modified (already-correct 25-03 component fix; the defect was the wrapper chain above it).
- Regression guard implemented as a source-string assertion rather than a jsdom render, because jsdom does no layout and would falsely imply visual coverage.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. Git emitted the expected LF→CRLF warning when staging the new test file on Windows (cosmetic, no effect).

## Verification
- Task 1 grep gate: `relative group/card h-full` ×1 in dashboard-client.tsx; `h-full` ×1 in draggable-repo-card.tsx; `h-full` ×2 in repo-card.tsx (untouched) — **PASS**.
- `npx vitest run src/components/dnd/repo-card-height-chain.test.ts` — 2/2 **PASS**.
- `npm run type-check` (`tsc --noEmit`) — **clean**.
- `npm test -- --run` — full suite **525/525 passed** (95 files); non-regressing vs the 517 baseline (delta is concurrent GitGowen tests + this plan's 2 new tests).

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 25-08 records its own completion only. Phase-25-level completion is DEFERRED to the orchestrator's re-verifier (do NOT treat this SUMMARY as phase closure).
- Human visual UAT still required (25-UAT Test 6): open the dashboard with repos of varied description length and confirm every card in a visible row is the same height; confirm drag-to-project and viewer-click still work (wrapper change is layout-only).
- After the verifier re-runs and passes, remaining v1.3 work is Phase 24 (GitGowen Graph UI, In Progress): 24-07 real-repo UAT + 24-12/24-13.

## Self-Check: PASSED
- FOUND: src/app/(dashboard)/dashboard-client.tsx (h-full grid-item wrapper)
- FOUND: src/components/dnd/draggable-repo-card.tsx (h-full root wrapper)
- FOUND: src/components/dnd/repo-card-height-chain.test.ts (new regression guard)
- FOUND: commit 45df5a9 (Task 1 fix)
- FOUND: commit 64edcb7 (Task 2 test)

---
*Phase: 25-repovault-improvements-see-docs-repository-design-improvemen*
*Completed: 2026-07-10*
