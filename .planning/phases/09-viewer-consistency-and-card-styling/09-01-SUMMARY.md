---
phase: 09-viewer-consistency-and-card-styling
plan: 01
subsystem: ui
tags: [react, tailwind, css, components, card-unification]

# Dependency graph
requires:
  - phase: 08-in-pane-file-viewer
    provides: GitHubViewerPane with 7-tab viewer including file content panel
provides:
  - Unified RepoCard component with neon-card CSS styling
  - Shared languageColors constant module
  - Data adapter functions for project repos and scout suggestions
  - All 6 pages wired to RepoCard + GitHubViewerPane slide-in
affects: [09-02-dead-code-cleanup]

# Tech tracking
tech-stack:
  added: []
  patterns: [neon-card CSS class for unified card borders, card-adapters pattern for data shape conversion, wrapper-based page-specific metadata]

key-files:
  created:
    - src/lib/language-colors.ts
    - src/lib/card-adapters.ts
  modified:
    - src/app/globals.css
    - src/components/dashboard/repo-card.tsx
    - src/components/dashboard/repo-grid.tsx
    - src/app/(dashboard)/trending/trending-client.tsx
    - src/app/(dashboard)/projects/[id]/project-detail-client.tsx
    - src/components/scout/scout-chat.tsx

key-decisions:
  - "RepoCard uses div with onClick instead of Link wrapper -- all navigation via GitHubViewerPane"
  - "Page-specific metadata (status badges, notes, AI recommendation context) rendered as wrappers outside the card"
  - "neon-card CSS class uses rgba(0,240,255) cyan for consistent border/glow accent"
  - "Trending source type added to sourceConfig for correct badge display"

patterns-established:
  - "Card adapter pattern: convert page-specific data shapes to RepoCardData via named adapter functions"
  - "Wrapper pattern: page-specific UI (status, notes, AI context) wraps the unified card rather than being props"

# Metrics
duration: 8min
completed: 2026-03-23
---

# Phase 9 Plan 1: Unified RepoCard and Viewer Wiring Summary

**Unified RepoCard with neon-cyan border styling and GitHubViewerPane slide-in wired to all 6 pages (dashboard, trending, projects, scout, all-repos, collections)**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-23T04:03:43Z
- **Completed:** 2026-03-23T04:11:47Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments
- Created unified RepoCard component with neon-card CSS class (cyan border, glow-intensify hover)
- Extracted languageColors to shared module, created adapter functions for project and scout data shapes
- Replaced inline JSX cards on trending, ProjectRepoCard on projects, and RepoSuggestionCard on scout with unified RepoCard
- Added GitHubViewerPane slide-in to projects page (replacing InlineGitHubViewer split-panel) and scout page (previously had no viewer)

## Task Commits

Each task was committed atomically:

1. **Task 1: Create shared utilities, neon-card CSS, refactor RepoCard, and create data adapters** - `e055ee4` (feat)
2. **Task 2: Wire all pages to use unified RepoCard with GitHubViewerPane** - `c58aabe` (feat)

## Files Created/Modified
- `src/lib/language-colors.ts` - Shared language color mapping extracted from repo-card, repo-suggestion-card, and repo-viewer-pane
- `src/lib/card-adapters.ts` - Data adapter functions: projectRepoToCardData, suggestionToCardData
- `src/app/globals.css` - Added .neon-card CSS class with cyan border and hover glow
- `src/components/dashboard/repo-card.tsx` - Refactored: removed Link wrapper, required onViewerOpen, uses neon-card class, imports shared languageColors
- `src/components/dashboard/repo-grid.tsx` - Updated onViewerOpen from optional to required
- `src/app/(dashboard)/trending/trending-client.tsx` - Replaced inline JSX cards with RepoCard, kept action buttons as wrappers
- `src/app/(dashboard)/projects/[id]/project-detail-client.tsx` - Replaced InlineGitHubViewer with GitHubViewerPane, replaced ProjectRepoCard with RepoCard + metadata wrapper
- `src/components/scout/scout-chat.tsx` - Replaced RepoSuggestionCard with RepoCard + ScoutSuggestionWrapper, added GitHubViewerPane

## Decisions Made
- RepoCard uses `<div role="button">` with onClick instead of Next.js Link wrapper -- onViewerOpen is now the sole click handler
- Page-specific metadata (project status badges, notes editor, AI recommendation context) rendered as wrappers outside the unified card, not as card props
- Added "trending" source type to sourceConfig so trending repos show an orange badge instead of defaulting to "Starred"
- neon-card CSS class uses the project's existing neon-cyan color (rgba(0,240,255)) for border accent

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Added trending source to sourceConfig**
- **Found during:** Task 1
- **Issue:** Trending repos use source="trending" but sourceConfig only had star/fork/manual/both -- trending cards would incorrectly show as "Starred"
- **Fix:** Added trending entry to sourceConfig with orange (#ff8c00) color
- **Files modified:** src/components/dashboard/repo-card.tsx
- **Verification:** TypeScript check passed
- **Committed in:** e055ee4

**2. [Rule 1 - Bug] Fixed ProjectNotesEditor onSave type mismatch**
- **Found during:** Task 2
- **Issue:** ProjectNotesEditor expects `onSave: (notes: string) => Promise<void>` but inline lambda returned void
- **Fix:** Made the lambda async with await on fetch call
- **Files modified:** src/app/(dashboard)/projects/[id]/project-detail-client.tsx
- **Verification:** `npx tsc --noEmit` passes with zero errors
- **Committed in:** c58aabe

---

**Total deviations:** 2 auto-fixed (2 bugs)
**Impact on plan:** Both fixes required for type correctness. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 02 (dead code cleanup) can now safely remove ProjectRepoCard, RepoSuggestionCard, InlineGitHubViewer, and inline languageColors from repo-viewer-pane
- TypeScript compiles cleanly, so removals can be verified incrementally with `tsc --noEmit`

---
*Phase: 09-viewer-consistency-and-card-styling*
*Completed: 2026-03-23*
