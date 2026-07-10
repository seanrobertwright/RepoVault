---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 06
subsystem: ui-presentation
tags: [design, titles, glow-removal, D-01, D-02]
requires: [25-01, 25-02, 25-04]
provides: [app-wide-title-calm]
affects:
  - src/app/(dashboard)/settings/page.tsx
  - src/components/scout/scout-chat.tsx
  - src/app/(dashboard)/trending/page.tsx
  - src/app/(dashboard)/repos/all-repos-client.tsx
  - src/app/(dashboard)/collections/[id]/collection-detail-client.tsx
  - src/app/(dashboard)/projects/[id]/project-detail-client.tsx
  - src/app/(dashboard)/compare/page.tsx
tech-stack:
  added: []
  patterns: [calm-title-treatment "text-2xl font-semibold text-foreground tracking-tight"]
key-files:
  created: []
  modified:
    - src/app/(dashboard)/settings/page.tsx
    - src/components/scout/scout-chat.tsx
    - src/app/(dashboard)/trending/page.tsx
    - src/app/(dashboard)/repos/all-repos-client.tsx
    - src/app/(dashboard)/collections/[id]/collection-detail-client.tsx
    - src/app/(dashboard)/projects/[id]/project-detail-client.tsx
    - src/app/(dashboard)/compare/page.tsx
decisions:
  - "Scout header h1 kept its compact text-lg/tracking-wide sizing (not bumped to text-2xl) per plan — only de-glowed and recolored."
  - "Out-of-scope title-idiom sites (compare-client.tsx, collections-client.tsx owned by 25-04; projects-client.tsx list page) left untouched per scope boundary."
metrics:
  duration: ~10m
  completed: 2026-07-10
status: complete
---

# Phase 25 Plan 06: Calm the remaining page titles Summary

Removed standing neon `text-shadow` glow and applied the established calm-title treatment (`text-2xl font-semibold text-foreground tracking-tight`) to the seven page-title files that no other Phase 25 plan owns — closing the D-01/D-02 coverage gap on the goal-named Settings and Scout screens plus Trending, All Repositories, Collection/Project detail, and the Compare wrapper states.

## What Was Built

**Task 1 — goal-named Settings + Scout titles** (commit `b57a4a1`)
- `settings/page.tsx` h1: deleted inline `textShadow` glow; `text-3xl font-bold text-primary` → `text-2xl font-semibold text-foreground` (kept `tracking-tight`).
- `scout-chat.tsx` header h1 "AI Repo Scout": deleted inline glow; `text-primary`→`text-foreground`, `font-bold`→`font-semibold`; kept compact `text-lg tracking-wide` sizing per plan.
- `scout-chat.tsx` empty-state h2 "AI Repo Scout": deleted inline glow; `font-bold`→`font-semibold`; kept `text-2xl mb-3` and existing `text-foreground`.

**Task 2 — remaining page titles** (commit `d25b74a`)
- `trending/page.tsx` h1: deleted glow; calmed size/weight/color while preserving `flex items-center gap-3` icon utilities.
- `all-repos-client.tsx` h1: deleted glow; calm class string.
- `collection-detail-client.tsx` InlineEdit title: `className` re-styled to calm treatment (no inline glow prop existed).
- `project-detail-client.tsx`: both the archived `<h1>{name}</h1>` and the InlineEdit title className calmed; Archived chip / InlineEdit behavior untouched.
- `compare/page.tsx`: both wrapper-state h1s (unauthenticated "Repo Comparison" + empty-results "No Repositories Found") de-glowed and calmed.

## Verification

- `npm run type-check` clean after each task.
- `npm run build` succeeds (wave gate) — all routes compiled.
- Per-file source-grep assertions pass: no `textShadow` or `text-3xl font-bold text-primary` remains on any of this plan's seven files.

## Deviations from Plan

None — plan executed exactly as written.

## Out-of-Scope Observations (not fixed — scope boundary)

The app-wide traceability grep still shows the title-idiom on three files this plan does NOT own:
- `compare/compare-client.tsx` (line 233-234) and `collections/collections-client.tsx` (line 62-63) — owned by plan 25-04.
- `projects/projects-client.tsx` (line 91, uses `var(--glow-muted)`) — the projects-list page, not in any read file set of this plan.

These are left for their owning plans; the phase-level app-wide clear only completes once 25-04 also lands.

## Self-Check: PASSED
- Commits `b57a4a1`, `d25b74a` present in git log.
- All seven modified files exist on disk.
