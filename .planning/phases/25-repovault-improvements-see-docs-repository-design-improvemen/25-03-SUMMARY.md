---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 03
subsystem: ui
tags: [repo-card, layout, equal-height, line-clamp, glow, drop-shadow, semantic-color, dashboard]

# Dependency graph
requires:
  - phase: 25-repovault-improvements-see-docs-repository-design-improvemen
    plan: 01
    provides: Light-glow default baseline + de-Orbitron heading typography (the calm baseline this card is judged against)
provides:
  - Equal-height repo card — muted-italic "No description" fallback, single-row ≤3-tag + "+N" chips, mt-auto bottom-pinned stats footer (D-06)
  - De-glowed repo card — no standing box-glow, no body/icon drop-shadows, hover glow only (D-01, repo-card slice)
  - Neutral repo-card category colors — Star/Fork stat icons + source badge muted; genuine forks-behind (red) + up-to-date (green) preserved (D-05, repo-card slice)
  - repo-card.test.tsx — render coverage for fallback/clamp/tag-cap/footer + glow/drop-shadow + neutral-color + preserved warning/success
affects: [25-04, 25-05, phase-25-visual-baseline]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Description block ALWAYS renders (real line-clamp-2 text OR italic muted fallback) so tag-less/desc-less cards reserve equal space"
    - "Equal-height alignment = grid default stretch (card h-full) + inner flex-col + mt-auto footer; flex-1 description absorbs content-length variance"
    - "Single-row tags = flex-nowrap overflow-hidden with shrink-0 whitespace-nowrap chips; existing slice(0,3) + '+N' never wraps"
    - "Category-color neutralization keeps warning/success semantics: only decorative rainbow (source badge, star/fork counts) goes muted; destructive/green stay"

key-files:
  created:
    - src/components/dashboard/repo-card.test.tsx
  modified:
    - src/components/dashboard/repo-card.tsx

key-decisions:
  - "Neutralized the source badge to a single --muted-foreground treatment (via a NEUTRAL const) rather than a single accent — icon + label already distinguish source; the color no longer competes. The 'red star must go' constraint is satisfied and the whole rainbow is retired at once."
  - "Kept both flex-1 on the description AND mt-auto on the footer. flex-1 grows the description to fill; mt-auto is the explicit bottom-pin guarantee for the tag-less/short-description case. Belt-and-suspenders, harmless overlap."
  - "Did NOT add a min-height reservation for the tags row (plan left it to discretion) — grid stretch + mt-auto already equalize heights, so the extra slot was unnecessary complexity."
  - "Left the language color-dot (identity, not category rainbow), the latest-release text-chart-5 accent, and the language dot's shadow-sm untouched — D-05 targets the category rainbow, not language identity or release semantics."

requirements-completed: [D-06]
requirements-advanced: [D-01, D-05]

# Metrics
duration: 4min
completed: 2026-07-10
status: complete
---

# Phase 25 Plan 03: Repo Card Stabilization (equal-height + de-glow + neutral colors) Summary

**Stabilized `repo-card.tsx` — every card in a grid row is now equal height (muted-italic "No description" fallback, single non-wrapping ≤3-tag + "+N" row, `mt-auto` bottom-pinned stats), the standing neon glow and all body/icon drop-shadows are gone (hover glow only), and the category rainbow is neutralized while the genuine forks-behind (red) and up-to-date (green) semantics are preserved.**

## Performance

- **Duration:** ~4 min
- **Completed:** 2026-07-10
- **Tasks:** 2 (Task 1 via TDD RED→GREEN)
- **Files:** 1 modified (`repo-card.tsx`) + 1 created (`repo-card.test.tsx`)
- **Tests:** 9/9 green; `npm run type-check` clean

## Accomplishments

- **D-06 (equal-height layout):** The description block now always renders — a real description gets `line-clamp-2`, an empty/falsy one gets a dedicated `italic text-muted-foreground/60` "No description" placeholder — so desc-less cards still reserve the space. The tags container switched from `flex flex-wrap` to `flex flex-nowrap overflow-hidden` (chips made `shrink-0 whitespace-nowrap`) so the existing `.slice(0, 3)` + `+N` chip can never wrap to a second row. The stats/footer row gained `mt-auto`, pinning it to the card's bottom edge; combined with the card's `h-full` and the inner `flex flex-col`, cards with differing content align their footers and read as equal height across a row.
- **D-01 (de-glow, repo-card slice):** Dropped the standing `shadow-[var(--glow-muted)]` from the card root while retaining the subtle `hover:shadow-[var(--glow)]`. Stripped every `drop-shadow-*` utility (one `drop-shadow-md` on the name + eleven `drop-shadow-sm` across the source badge, description, language, star/fork/release/activity stats, and fork-freshness text/icons) — zero `drop-shadow` remain in the file.
- **D-05 (neutral category colors, repo-card slice):** Neutralized the `sourceConfig` rainbow to a single `--muted-foreground` treatment (new `NEUTRAL` const), and changed the Star stat icon from `text-destructive` and the Fork stat icon from `text-ring` to `text-muted-foreground`. Preserved the genuine semantics: the forks-behind warning (`text-destructive` + `Skull`) and the "Up to date" `text-green-500` success indicator are untouched, as are the language color-dot and the release accent.

## Task Commits

Each task committed atomically:

1. **Task 1 (D-06) — RED:** `916c7d4` (test) — failing tests for italic fallback, single-row tags, mt-auto footer
2. **Task 1 (D-06) — GREEN:** `937fc95` (feat) — desc fallback + flex-nowrap tags + mt-auto footer
3. **Task 2 (D-01 + D-05):** `a34680b` (refactor) — de-glow, drop-shadow strip, neutral colors + tests

**Plan metadata:** docs commit (this SUMMARY + STATE + ROADMAP).

## Files Created/Modified

- `src/components/dashboard/repo-card.tsx` — Description split into real-clamped vs italic-muted fallback (always renders); tags `flex-wrap`→`flex-nowrap overflow-hidden` with `shrink-0` chips; footer `mt-auto`; card-root standing glow removed; all `drop-shadow-*` stripped; `sourceConfig` neutralized to a `NEUTRAL` const; Star/Fork stat icons → `text-muted-foreground`.
- `src/components/dashboard/repo-card.test.tsx` — New. 9 render tests: D-06 (fallback styling, clamp, tag-cap single-row, mt-auto/flex-col footer), D-01 (standing-glow removed + hover glow kept, zero drop-shadow), D-05 (neutral star/fork icons, preserved forks-behind red, preserved up-to-date green).

## Decisions Made

- Neutralized the source badge to a single `--muted-foreground` treatment via a `NEUTRAL` const (icon + label already convey source; retires the whole rainbow at once and satisfies "the red star must go").
- Kept both `flex-1` on the description and `mt-auto` on the footer — `flex-1` grows to fill, `mt-auto` is the explicit bottom-pin for the short/absent-description case.
- Skipped a tags-row min-height reservation (grid stretch + `mt-auto` already equalize heights).
- Left the language color-dot, its `shadow-sm`, and the release `text-chart-5` accent untouched — D-05 targets the decorative category rainbow, not language identity or release semantics.

## Deviations from Plan

None — plan executed as written. (The plan's line-number references were slightly off due to prior wave edits, but every specified element was located and changed as intended.)

## Issues Encountered

- A concurrent session committed an unrelated phase-24 planning-doc change (`947cde7`, `.planning/phases/24-.../24-UAT.md`) that interleaved between this plan's `feat` and `refactor` commits. It touches no source files and none of this plan's artifacts; my three commits each contain only `repo-card.tsx`/`repo-card.test.tsx` (verified via `git show --stat`). No action needed.

## Known Stubs

None — no hardcoded empty data, placeholders, or unwired components introduced. (The italic "No description" text is an intentional design fallback, not a data stub.)

## User Setup Required

None.

## Next Phase Readiness

- Wave 2 sibling `25-04` (empty states) can proceed; it does not own `repo-card.tsx`, so no merge conflict.
- Wave gate `npm run build` is the orchestrator's responsibility; `type-check` + the 9-test suite pass locally.
- Human UAT recommended (D-06/D-01/D-05 are visual): confirm a row of varying-content cards is visibly equal height, cards show only a subtle hover glow (no standing neon), star/fork counts read neutral, and the forks-behind (red) + up-to-date (green) states still stand out.

## Self-Check: PASSED

- Both target files present on disk: `src/components/dashboard/repo-card.tsx`, `src/components/dashboard/repo-card.test.tsx`.
- All three task commits verified in git history: `916c7d4`, `937fc95`, `a34680b`.
- `npx vitest run src/components/dashboard/repo-card.test.tsx` → 9/9 green; `npm run type-check` clean; zero `drop-shadow` utilities remain in `repo-card.tsx`.

---
*Phase: 25-repovault-improvements-see-docs-repository-design-improvemen*
*Completed: 2026-07-10*
