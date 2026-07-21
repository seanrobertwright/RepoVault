---
status: diagnosed
trigger: "Phase 25 UAT Test 6 (D-06): repo cards in the same dashboard grid row are unequal height, despite 25-03 claiming equal-height was implemented."
created: 2026-07-10
updated: 2026-07-10
mode: find_root_cause_only
---

## Current Focus

hypothesis: CONFIRMED — the `h-full` on the RepoCard root has no unbroken definite-height parent chain in the dashboard render path, because two intermediate wrappers (dashboard per-card `div` + DraggableRepoCard `div`) lack `h-full`. So each card shrink-wraps its content instead of filling the stretched grid track.
test: static layout analysis of the grid → wrapper → card CSS chain, cross-checked against 25-03 plan/summary scope.
expecting: N/A — root cause confirmed.
next_action: return diagnosis to gap-closure planner (no fix applied).

## Symptoms

expected: Every repo card in the same visible grid row is equal height regardless of description/tags/footer content (D-06 promise).
actual: Cards in the same row are visibly different heights; each card is only as tall as its own content.
errors: none (visual/layout only; no console errors).
reproduction: Open dashboard grid with repos whose descriptions/tag rows vary in length; observe cards in one row are unequal height.
started: D-06 was claimed implemented in 25-03; the fix targeted repo-card.tsx only and was never wired through the dashboard's actual wrapper chain.

## Eliminated

- hypothesis: Grid container uses items-start / auto-rows that defeats stretch.
  evidence: Grid is `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4` with NO align override — default align-items:stretch is in effect. Grid is correct.
  timestamp: 2026-07-10

- hypothesis: RepoCard root lacks h-full / mt-auto (fix reverted).
  evidence: repo-card.tsx:58 defaultCardClasses includes `h-full`; inner content div gets `h-full` (line 92); footer has `mt-auto` (line 153). Component-level fix is present and intact.
  timestamp: 2026-07-10

## Evidence

- checked: src/components/dashboard/repo-grid.tsx
  found: `RepoGrid` grid uses default stretch and renders RepoCard as a direct child — but the dashboard does NOT use RepoGrid.
  implication: The intended equal-height path is bypassed by the real dashboard render.

- checked: src/app/(dashboard)/dashboard-client.tsx:541-565
  found: Dashboard has its own grid. Each grid CHILD is `<div className="relative group/card">` (line 543, NO h-full) which contains absolute overlays + `<DraggableRepoCard>` (line 564).
  implication: The grid item is wrapper A (relative group/card), not the card.

- checked: src/components/dnd/draggable-repo-card.tsx:47-60
  found: DraggableRepoCard root `<div>` className (line 52) carries only drag/opacity/hover-shadow classes — NO h-full. It renders `<RepoCard className={undefined}>` inside (undefined → RepoCard uses defaultCardClasses with h-full).
  implication: Wrapper B breaks the height:100% chain.

- checked: CSS height:100% resolution
  found: grid item (wrapper A) stretches to row-track height = definite. Wrapper B is a normal block child of A with height:auto (no h-full) → shrink-wraps content. RepoCard `h-full` = 100% of B, but B is auto → resolves to content height. Card = content height, not track height.
  implication: The card sits at content height inside the (invisibly) stretched wrapper A → unequal card heights across the row.

- checked: 25-03-PLAN.md:21,60 and 25-03-SUMMARY.md:24
  found: 25-03 scoped ONLY repo-card.tsx; assumed "grid default stretch (card h-full)" as a direct parent/child; explicitly marked dashboard-client.tsx "context only, not edited here". Unit tests (jsdom) only assert class presence, cannot verify layout.
  implication: Scenario 3 — the equal-height mechanism was applied to the component but never wired through the dashboard's two-wrapper render path.

## Resolution

root_cause: In the dashboard render path, two intermediate wrappers between the CSS grid item and the `h-full` RepoCard lack `h-full`, breaking the height:100% chain. (1) The per-card grid child `<div className="relative group/card">` at dashboard-client.tsx:543 and (2) the DraggableRepoCard root `<div>` at draggable-repo-card.tsx:52 both have height:auto. Because the card's `h-full` resolves against an auto-height parent (wrapper B), each card shrink-wraps its own content instead of filling the stretched grid track — producing unequal heights. 25-03's equal-height fix was correct at the component level but never applied to the actual dashboard wrapper chain (25-03 treated dashboard-client.tsx as context-only).
fix: (planner) Add `h-full` to both intermediate wrappers so the definite-height chain is unbroken: dashboard-client.tsx:543 `relative group/card` → `relative group/card h-full`, and draggable-repo-card.tsx:52 wrapper className → add `h-full`. Presentation-only.
verification: (pending human UAT after fix)
files_changed: []
