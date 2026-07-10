---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 04
subsystem: ui
tags: [react, nextjs, tailwind, empty-state, compare, collections, typography, D-04, D-01, D-02]

# Dependency graph
requires:
  - phase: 25-repovault-improvements (Plan 01)
    provides: Light-glow default + Rajdhani sentence-case heading baseline the calm titles build on
  - phase: 25-repovault-improvements (Plan 02/06)
    provides: Established calm-title idiom (text-2xl font-semibold text-foreground tracking-tight, no inline glow) reused here
provides:
  - Shared reusable EmptyState component (icon + title + one-line explainer + primary action + optional secondary action)
  - Purposeful Compare empty state (locked review copy, [Add a repo] focuses RepoSelector, [Use last comparison] shown only with a saved comparison)
  - Purposeful Collections empty state ([New Collection] opens CreateCollectionModal; lucide FolderPlus icon replaces the emoji)
  - De-glowed, calmer sentence-case Compare + Collections page titles
affects: [future dashboard filtered-empty state reuse of EmptyState, phase-25 app-wide title-calm completion]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Shared EmptyState card: lucide icon in a bg-card/border-border circle + sentence-case title + muted one-line explainer + shadcn Button primary (+ optional outline secondary); presentation-only, invokes caller handlers"
    - "Empty-state primary action focuses an existing control via a wrapper ref + querySelector('input').focus() + scrollIntoView — no new data path"
    - "calm-title-treatment: text-2xl font-semibold text-foreground tracking-tight (inline textShadow removed)"

key-files:
  created:
    - src/components/ui/empty-state.tsx
    - src/components/ui/empty-state.test.tsx
  modified:
    - src/app/(dashboard)/compare/compare-client.tsx
    - src/app/(dashboard)/collections/collections-client.tsx

key-decisions:
  - "EmptyState typed its icon prop as lucide's LucideIcon component (rendered internally as <Icon className=... />) rather than a pre-rendered ReactNode, so callers pass GitCompareArrows/FolderPlus directly and the card owns consistent icon sizing/color"
  - "Compare's [Add a repo] uses a wrapper ref around the always-rendered RepoSelector and focuses its <input> via querySelector — kept entirely within compare-client.tsx (RepoSelector untouched, no new prop/ref surface)"
  - "Secondary action is passed as undefined (not omitted conditionally in JSX) when savedComparisons is empty, so the component's single optional-render path drives visibility"

requirements-completed: [D-04, D-01, D-02]

coverage:
  - id: D1
    description: "D-04: shared EmptyState component exists (icon/title/description/primary + optional secondary) with unit coverage of render + action-click behavior"
    requirement: "D-04"
    verification:
      - kind: unit
        ref: "src/components/ui/empty-state.test.tsx#EmptyState (D-04)"
        status: pass
    human_judgment: false
  - id: D2
    description: "D-04: Compare empty state uses the locked review copy with [Add a repo] (focuses RepoSelector) + [Use last comparison] (handleLoadComparison(savedComparisons[0])) shown only when a saved comparison exists; Collections offers [New Collection] (setModalOpen(true))"
    requirement: "D-04"
    verification:
      - kind: unit
        ref: "npm run type-check + npm test (484 passed) — handlers wired, no orphaned actions"
        status: pass
    human_judgment: true
    rationale: "That the wired primary/secondary actions produce the intended runtime effect (focus/scroll, load, modal open) on the live pages is best confirmed by human UAT on /compare and /collections."
  - id: D3
    description: "D-01/D-02: Compare + Collections page titles de-glowed (no inline textShadow), text-foreground, calmer text-2xl font-semibold sentence-case"
    requirement: "D-01"
    verification:
      - kind: manual_procedural
        ref: "Source: neither h1 retains textShadow/text-3xl font-bold text-primary; both use the calm idiom"
        status: pass
    human_judgment: true
    rationale: "Glow removal and calmer weight/size are visual-aesthetic judgments requiring a human to confirm against the review 'Proposed' mockup."

# Metrics
duration: 6min
completed: 2026-07-10
status: complete
---

# Phase 25 Plan 04: Purposeful Empty States + Calm Compare/Collections Titles Summary

**Created a shared reusable `EmptyState` card (icon + title + one-line explainer + primary action + optional secondary) and wired it into Compare (locked review copy, [Add a repo]/[Use last comparison]) and Collections ([New Collection]), replacing the "dark void with a tiny icon / emoji" first-run experience; also de-glowed and calmed the Compare and Collections page titles.**

## Performance

- **Duration:** ~6 min
- **Completed:** 2026-07-10
- **Tasks:** 3 (Task 1 via TDD: RED → GREEN)
- **Files:** 2 created, 2 modified

## Accomplishments

- **D-04 (component):** New `src/components/ui/empty-state.tsx` — a centered card rendering a caller-supplied lucide icon, sentence-case title, muted one-line description, a primary `Button`, and an optional `outline` secondary `Button`. Presentation-only; it invokes caller handlers and adds no dependency or data path.
- **D-04 (Compare):** The empty state now shows the locked copy — title "Compare repos side by side", body "Stack up to 4 on stars, forks, activity and language. Pick your first two to begin." — with an [Add a repo] action that scrolls the always-rendered `RepoSelector` into view and focuses its search input, and a [Use last comparison] action (`handleLoadComparison(savedComparisons[0])`) rendered only when a saved comparison exists.
- **D-04 (Collections):** The `📁` emoji void is replaced with `EmptyState` (lucide `FolderPlus`), an explainer, and a [New Collection] primary action that opens the already-wired `CreateCollectionModal` via `setModalOpen(true)`.
- **D-01/D-02:** Both the Compare and Collections `<h1>` drop their inline `textShadow` glow and switch `text-3xl font-bold text-primary` → the established calm idiom `text-2xl font-semibold text-foreground tracking-tight` (Compare's leading icon recolored to `text-foreground` at a matching `w-6 h-6`).

## Task Commits

1. **Task 1 (RED): failing EmptyState render/action tests** — `49111c5` (test)
2. **Task 1 (GREEN): shared EmptyState component** — `b67fba7` (feat)
3. **Task 2: Compare empty state (locked copy) + calm title** — `46a1859` (feat)
4. **Task 3: Collections empty state ([New Collection]) + calm title** — `7b6bd52` (feat)

_Task 1 followed TDD (test → feat); no refactor commit needed._

## Files Created/Modified

- `src/components/ui/empty-state.tsx` (created) — Reusable `EmptyState` with `icon` (LucideIcon), `title`, `description`, `primaryAction`, optional `secondaryAction`; built on the shadcn `Button` primitive.
- `src/components/ui/empty-state.test.tsx` (created) — Render + action-click coverage: title/description/primary render and fire; secondary renders + fires only when provided (3 tests).
- `src/app/(dashboard)/compare/compare-client.tsx` (modified) — Imports `EmptyState`; adds a `repoSelectorRef` + `handleFocusRepoSelector`; wraps `RepoSelector` in the ref'd div; replaces the two-line void empty state with `EmptyState` (locked copy + conditional secondary); de-glows/calms the title `<h1>`.
- `src/app/(dashboard)/collections/collections-client.tsx` (modified) — Imports `EmptyState` + `FolderPlus`; replaces the emoji empty branch with `EmptyState` (+ [New Collection] → `setModalOpen(true)`); de-glows/calms the title `<h1>`. Header-button `Plus` import retained (still used).

## Decisions Made

- **Icon prop as a component, not a node:** `EmptyState.icon` is typed `LucideIcon` and rendered internally, so both callers pass `GitCompareArrows`/`FolderPlus` bare and the card enforces consistent icon sizing/color.
- **Focus without touching RepoSelector:** the [Add a repo] action uses a wrapper `ref` + `querySelector("input")?.focus()` + `scrollIntoView`, keeping all changes inside `compare-client.tsx` (no new prop/ref surface on `RepoSelector`, matching the plan's file scope).

## Deviations from Plan

None — plan executed exactly as written.

## Threat Surface

Presentation-layer only, matching the plan's threat register (T-25-04-01, accept). `EmptyState` renders caller-supplied static copy and invokes existing client handlers (focus a selector, load a saved comparison, open a modal); no user input is parsed and no new endpoint or data-fetch surface was added.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- `EmptyState` is now available for the planned dashboard filtered-empty state and any future empty surfaces.
- With Compare/Collections titles calmed, phase-25's app-wide D-01/D-02 title-calm is complete (25-06 had flagged these two files as owned here).
- Recommended human UAT (plan verification): on `/compare` with no repos, confirm the purposeful card with the locked copy, a working [Add a repo], and [Use last comparison] only when a saved comparison exists; on `/collections` with none created, confirm the card and a working [New Collection]; both titles read as calm sentence-case sans with no glow.

## Self-Check: PASSED

- `src/components/ui/empty-state.tsx`, `src/components/ui/empty-state.test.tsx`, `compare-client.tsx`, `collections-client.tsx` all present on disk.
- Commits `49111c5`, `b67fba7`, `46a1859`, `7b6bd52` present in git history.
- `npm run type-check` clean; `npm test` 484 passed; `npm run build` succeeded (/compare + /collections compiled).

---
*Phase: 25-repovault-improvements-see-docs-repository-design-improvemen*
*Completed: 2026-07-10*
