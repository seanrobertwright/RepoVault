---
phase: 09-viewer-consistency-and-card-styling
plan: 02
subsystem: ui
tags: [react, cleanup, dead-code, components]

# Dependency graph
requires:
  - phase: 09-viewer-consistency-and-card-styling
    plan: 01
    provides: Unified RepoCard and GitHubViewerPane wired to all pages
provides:
  - Zero dead viewer/card components in codebase
  - Zero temp files in src/
  - Deduplicated languageColors across compare components
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns: [shared languageColors import replaces inline duplicates]

key-files:
  created: []
  modified:
    - src/lib/card-adapters.ts
    - src/components/compare/comparison-table.tsx
    - src/components/compare/repo-selector.tsx
  deleted:
    - src/components/repos/repo-viewer-pane.tsx
    - src/components/repos/file-tree.tsx
    - src/components/repos/readme-viewer.tsx
    - src/components/repos/repo-actions.tsx
    - src/components/projects/inline-github-viewer.tsx
    - src/components/projects/project-repo-card.tsx
    - src/components/projects/readme-preview.tsx
    - src/components/scout/repo-suggestion-card.tsx

key-decisions:
  - "Moved ProjectRepoData type to card-adapters.ts before deleting project-repo-card.tsx"
  - "Deduplicated languageColors in compare components by importing from shared module"

patterns-established:
  - "All language color lookups use shared src/lib/language-colors.ts import"

# Metrics
duration: 3min
completed: 2026-03-23
---

# Phase 9 Plan 2: Dead Code Cleanup Summary

**Deleted 8 dead components (RepoViewerPane + deps, InlineGitHubViewer, ProjectRepoCard, ReadmePreview, RepoSuggestionCard), 40+ temp files, and deduplicated languageColors in compare module**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-23T04:14:19Z
- **Completed:** 2026-03-23T04:17:18Z
- **Tasks:** 1 of 2 (Task 2 is human verification checkpoint)
- **Files changed:** 52 (8 deleted components, 40+ deleted temp files, 4 modified)

## Accomplishments
- Deleted RepoViewerPane and its 3 exclusive dependencies (file-tree, readme-viewer, repo-actions)
- Deleted InlineGitHubViewer, ProjectRepoCard, ReadmePreview (all replaced by unified RepoCard in Plan 01)
- Deleted RepoSuggestionCard (replaced by unified RepoCard in Plan 01)
- Deleted 40+ .tmp.* files across src/
- Moved ProjectRepoData type to card-adapters.ts to preserve type used by project-detail-client
- Deduplicated languageColors in comparison-table.tsx and repo-selector.tsx

## Task Commits

Each task was committed atomically:

1. **Task 1: Delete dead components and orphaned files** - `a3c2d35` (chore)

## Files Created/Modified
- `src/lib/card-adapters.ts` - Added ProjectRepoData export (moved from deleted project-repo-card.tsx)
- `src/app/(dashboard)/projects/[id]/project-detail-client.tsx` - Updated ProjectRepoData import to card-adapters
- `src/components/compare/comparison-table.tsx` - Replaced inline languageColors with shared import
- `src/components/compare/repo-selector.tsx` - Replaced inline languageColors with shared import

## Files Deleted
- `src/components/repos/repo-viewer-pane.tsx` - Dead viewer (replaced by GitHubViewerPane)
- `src/components/repos/file-tree.tsx` - Only used by RepoViewerPane
- `src/components/repos/readme-viewer.tsx` - Only used by RepoViewerPane
- `src/components/repos/repo-actions.tsx` - Only used by RepoViewerPane
- `src/components/projects/inline-github-viewer.tsx` - Replaced by GitHubViewerPane
- `src/components/projects/project-repo-card.tsx` - Replaced by unified RepoCard
- `src/components/projects/readme-preview.tsx` - Only used by ProjectRepoCard
- `src/components/scout/repo-suggestion-card.tsx` - Replaced by unified RepoCard
- 40+ `.tmp.*` files across src/

## Decisions Made
- Moved ProjectRepoData type to card-adapters.ts rather than creating a new types file -- card-adapters already serves as the bridge between project data and the unified card
- Deduplicated languageColors in compare components as part of cleanup (Rule 2 - missing consistency)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Moved ProjectRepoData type before deleting source file**
- **Found during:** Task 1, Group 2
- **Issue:** project-detail-client.tsx imports ProjectRepoData type from project-repo-card.tsx which is being deleted
- **Fix:** Exported ProjectRepoData from card-adapters.ts, updated import in project-detail-client.tsx
- **Files modified:** src/lib/card-adapters.ts, src/app/(dashboard)/projects/[id]/project-detail-client.tsx
- **Verification:** `npx tsc --noEmit` passes
- **Committed in:** a3c2d35

**2. [Rule 2 - Missing Critical] Deduplicated languageColors in compare components**
- **Found during:** Task 1, Group 5
- **Issue:** comparison-table.tsx and repo-selector.tsx each had inline languageColors duplicates
- **Fix:** Replaced with import from shared src/lib/language-colors.ts
- **Files modified:** src/components/compare/comparison-table.tsx, src/components/compare/repo-selector.tsx
- **Verification:** `npx tsc --noEmit` passes
- **Committed in:** a3c2d35

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 missing critical)
**Impact on plan:** Both fixes necessary for correctness. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All dead code removed, codebase is clean
- Awaiting human verification (Task 2 checkpoint) to confirm visual consistency across all pages

---
*Phase: 09-viewer-consistency-and-card-styling*
*Completed: 2026-03-23*

## Self-Check: PASSED
- Commit a3c2d35: FOUND
- All 8 dead component files: CONFIRMED DELETED
- SUMMARY.md: FOUND
