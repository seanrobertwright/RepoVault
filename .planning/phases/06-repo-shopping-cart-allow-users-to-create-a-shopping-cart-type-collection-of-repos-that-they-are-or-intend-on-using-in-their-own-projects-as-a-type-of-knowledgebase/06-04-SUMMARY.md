---
phase: 06-repo-shopping-cart
plan: 04
subsystem: projects-add-to-project
tags: [ui, component, integration, api]
dependency_graph:
  requires: ["06-02", "06-03"]
  provides: ["AddToProjectButton", "repoFullName-auto-import"]
  affects: ["dashboard", "trending", "scout", "project-detail"]
tech_stack:
  added: []
  patterns: ["two-step-dropdown", "bulk-selection", "vault-search-picker"]
key_files:
  created:
    - src/components/projects/add-to-project-button.tsx
  modified:
    - src/app/api/projects/[id]/repos/route.ts
    - src/app/(dashboard)/dashboard-client.tsx
    - src/app/(dashboard)/trending/trending-client.tsx
    - src/components/scout/repo-suggestion-card.tsx
    - src/app/(dashboard)/projects/[id]/project-detail-client.tsx
decisions:
  - Used inline RepoCard rendering in dashboard instead of RepoGrid to support checkbox overlay
  - API auto-imports repos from GitHub when repoFullName provided without existing DB entry
  - Project detail uses vault-only search picker instead of global AddToProjectButton
metrics:
  duration: 6min
  completed: 2026-03-17
---

# Phase 06 Plan 04: Add to Project Button Summary

Two-step AddToProjectButton dropdown with project picker then status picker, integrated across all four surfaces with bulk add and auto-import support.

## What Was Built

### AddToProjectButton Component
- Two-step dropdown: Step 1 picks a project, Step 2 picks a status (using/evaluating/planned/deprecated)
- Inline project creation (name only) from the dropdown
- Already-added repos shown as disabled with "Already added" label
- Bulk mode via `bulkRepoIds` prop for multi-select from dashboard
- Green flash animation on successful add
- Close on outside click and Escape key
- Back arrow navigation from status picker to project picker
- Icon and button variants for different contexts

### Integration Across Surfaces

**Dashboard:** Per-card AddToProjectButton (icon variant, visible on hover). Checkbox bulk selection with floating action bar showing "Add N to Project" button. Project membership map fetched on mount.

**Trending:** AddToProjectButton added to both "Recommended for You" and "Trending on GitHub" card action rows. Uses `repoFullName` for auto-import since trending repos may not be in DB.

**Scout:** AddToProjectButton added to RepoSuggestionCard action bar alongside Star, Compare, and Save buttons. Same repoFullName pattern as trending.

**Project Detail:** Replaced placeholder "Add Repos" button with functional vault search picker. Searches user's existing repos, shows disabled state for already-added, inline status picker per repo.

### API Enhancement
- POST `/api/projects/[id]/repos` now accepts `repoFullName` as alternative to `repoId`
- When `repoFullName` provided, looks up existing repo in DB or auto-imports from GitHub API
- Uses session access token for GitHub API calls during auto-import

## Deviations from Plan

None - plan executed exactly as written.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 | b836671 | AddToProjectButton with two-step dropdown |
| 2 | e874cd9 | Integrate across all surfaces + API update |

## Self-Check: PASSED
