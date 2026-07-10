---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 07
subsystem: ui-presentation
tags: [color-semantics, typography, gap-closure, presentation-only]
requires:
  - "25-06 calm-title idiom (text-2xl font-semibold text-foreground tracking-tight)"
  - "25-02 D-05 accent create-button family (bg-primary/15 border border-primary/40 text-primary)"
provides:
  - "Projects list page title calmed to the app-wide 25-06 treatment (closes 25-VERIFICATION truth #13)"
  - "All false-destructive create buttons/chrome de-reded to the primary accent (closes D-05 WR-01 x3)"
affects:
  - "src/app/(dashboard)/projects/projects-client.tsx"
  - "src/app/(dashboard)/collections/collections-client.tsx"
  - "src/components/scout/scout-chat.tsx"
tech-stack:
  added: []
  patterns:
    - "destructive->primary token swap for false-destructive create actions (red reserved for genuine destructive/warning per D-05)"
    - "destructive->border-border neutral for decorative chrome dividers"
key-files:
  created: []
  modified:
    - "src/app/(dashboard)/projects/projects-client.tsx"
    - "src/app/(dashboard)/collections/collections-client.tsx"
    - "src/components/scout/scout-chat.tsx"
decisions:
  - "D-01/D-02: Projects <h1> matches the 25-06 sibling calm-title className verbatim; standing inline textShadow glow deleted (not retinted)."
  - "D-05: false-destructive create buttons (Projects New/Create Project, Collections New Collection, Scout New Chat) read as primary accent, not alarm-red."
  - "D-05/D-07: Scout chat chrome dividers neutralized to border-border; the one genuine per-session delete-hover (hover:text-destructive, L374) surgically preserved."
metrics:
  duration: ~8min
  completed: 2026-07-10
  tasks: 3
  files: 3
status: complete
---

# Phase 25 Plan 07: Projects Title Calm + False-Destructive De-Red Gap Closure Summary

Closed the single formal Phase 25 verification gap (25-VERIFICATION truth #13 — the orphaned Projects `<h1>` still on the pre-phase `text-3xl font-bold` + inline neon `textShadow` idiom) plus the three operator-approved D-05 WR-01 advisory findings, in one presentation-only className / inline-style sweep across three existing `.tsx` files. No new files, symbols, components, or data/schema/routing/auth/API changes.

## What Was Built

**Task 1 — Projects list page (`projects-client.tsx`, commit `cd6e89f`)**
- `<h1>` recut from `text-3xl font-bold text-foreground tracking-tight` + `style={{ textShadow: "var(--glow-muted)" }}` to the verbatim 25-06 sibling idiom `text-2xl font-semibold text-foreground tracking-tight`, with the inline `style` prop removed entirely (standing glow deleted, not retinted). Element stays an `<h1>` rendering "Projects".
- Both false-destructive create buttons ("New Project" header button + "Create Project" empty-state button — byte-identical classNames) swapped from the `destructive/*` family to the `primary/*` accent family (`bg-primary/15 border border-primary/40 text-primary hover:bg-primary/25`), keeping layout/spacing/`hover:shadow-[var(--glow)]`/`transition-all duration-300`, onClick, Plus icon, and labels unchanged.

**Task 2 — Collections page (`collections-client.tsx`, commit `4df942c`)**
- "New Collection" create button swapped `destructive/*` → `primary/*` accent (identical token swap as Task 1). onClick, Plus icon, "New Collection" label, and the EmptyState below all unchanged.

**Task 3 — Scout chat (`scout-chat.tsx`, commit `5ff6aa3`)**
- Four chrome dividers neutralized `destructive/*` → `border-border` (sidebar wrapper `border-r`, new-chat container `border-b`, chat header `border-b`, input-row `border-t`).
- "New Chat" create button swapped to the same-file send-button accent family (`bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary`), and its inline red glow retinted `boxShadow: oklch(from var(--destructive) ...)` → `oklch(from var(--primary) ...)`.
- The one genuine destructive affordance — the per-session delete-hover `hover:text-destructive` on the `Trash2` button (~L374) — preserved verbatim, and is now the ONLY `destructive` reference in the file. The Scout error banner (`bg-red-500/10 border border-red-500/30 text-red-400`) left untouched.

## Grep Gate Results (all PASS)

- `projects-client.tsx`: `text-2xl font-semibold` >= 1; `textShadow` = 0; `text-3xl` = 0; `destructive` = 0; accent create-button className x2.
- `collections-client.tsx`: `destructive` = 0; accent create-button className x1.
- `scout-chat.tsx`: `destructive` = exactly 1 (the preserved `hover:text-destructive` delete-hover, L374); `var(--destructive)` = 0; `border-border` >= 4; accent New-Chat className present.

## Preserved Genuine Destructive/Warning Semantics (verified)

- Scout per-session delete-hover (`hover:text-destructive` on `Trash2`, scout-chat.tsx L374) — intact (grep confirms it is the sole surviving `destructive` token in the file).
- Scout error banner (`bg-red-500`, scout-chat.tsx ~L495) — intact.
- Forks-behind red (`Skull` / `text-destructive`) and "up to date" green live in `repo-card.tsx` / `stats-bar.tsx`, which are outside this plan's three files and were never touched.

## Verification

- `npm run type-check` — clean (0 TS errors).
- `npm test -- --run` — 517/517 tests passing across 94 files. No regression from the 25-VERIFICATION 489 baseline; the +28 delta is concurrent GitGowen test growth, not this plan (which no test targets by className).

## Deviations from Plan

None — plan executed exactly as written across all three tasks.

## Scope Fence Honored

Untouched: the six-theme system (theme-provider THEMES, theme-switcher), the Tron/Orbitron logo wordmark, accent hue tokens, the concurrent GitGowen graph work (src/components/graph, (viewer), src/lib/graph, github-viewer), and `.gitignore`. No data/schema/routing/auth/API surface changed (see threat model: no trust boundary introduced or crossed).

## Phase-Level Status

Plan 25-07 is complete at the plan level (ROADMAP checkbox `[x]`, STATE Current Position updated). Phase 25 completion is intentionally NOT claimed here — it is deferred to the orchestrator's post-execution re-verification per the gap-closure guard.

## Known Stubs

None.

## Self-Check: PASSED

- `src/app/(dashboard)/projects/projects-client.tsx` — FOUND (modified, commit cd6e89f)
- `src/app/(dashboard)/collections/collections-client.tsx` — FOUND (modified, commit 4df942c)
- `src/components/scout/scout-chat.tsx` — FOUND (modified, commit 5ff6aa3)
- Commit cd6e89f — FOUND
- Commit 4df942c — FOUND
- Commit 5ff6aa3 — FOUND
