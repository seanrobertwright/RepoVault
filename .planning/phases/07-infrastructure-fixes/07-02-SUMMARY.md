---
phase: 07-infrastructure-fixes
plan: 02
subsystem: ui
tags: [github-api, file-tree, branch-handling, react-props]

# Dependency graph
requires:
  - phase: none
    provides: existing FileTreeBrowser, GitHubViewerPane, InlineGitHubViewer components
provides:
  - FileTreeBrowser with defaultBranch and defaultBranchError prop support
  - Contents API with ref query parameter for branch-specific fetches
  - Warning banner showing specific error reason when default branch unavailable
affects: [08-file-viewer, github-viewer]

# Tech tracking
tech-stack:
  added: []
  patterns: [error-classification-in-catch-blocks, prop-drilling-with-error-context]

key-files:
  created: []
  modified:
    - src/components/github-viewer/FileTreeBrowser.tsx
    - src/components/github-viewer/GitHubViewerPane.tsx
    - src/components/projects/inline-github-viewer.tsx
    - src/app/api/repos/[id]/contents/route.ts

key-decisions:
  - "Warning banner is informational only (no retry button) per user decision"
  - "Error classification pattern: rate limit, repo not found, network error, generic fallback"

patterns-established:
  - "Error classification: HTTP 403/rate-limit -> 'Rate limit exceeded', 404 -> 'Repository not found', TypeError -> 'Network error'"
  - "Branch prop drilling: parent fetches githubInfo, extracts defaultBranch, classifies errors, passes both to child"

# Metrics
duration: 3min
completed: 2026-03-23
---

# Phase 7 Plan 2: Default Branch Propagation Summary

**defaultBranch prop propagation from viewer panes through FileTreeBrowser to contents API with error-classified warning banner**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-23T01:21:41Z
- **Completed:** 2026-03-23T01:24:58Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- FileTreeBrowser accepts defaultBranch and defaultBranchError props, replaces all hardcoded "main" with effectiveBranch
- Contents API route passes ref query parameter to GitHub API for branch-specific content fetches
- Both GitHubViewerPane and InlineGitHubViewer classify fetch errors into human-readable reason strings and pass them to FileTreeBrowser
- Amber warning banner displays specific error reason (rate limit, network error, repo not found) when default branch cannot be determined

## Task Commits

Each task was committed atomically:

1. **Task 1: Add ref query parameter to contents API and defaultBranch/defaultBranchError props to FileTreeBrowser** - `d90620e` (feat)
2. **Task 2: Pass defaultBranch and defaultBranchError from both parent panes to FileTreeBrowser** - `986d1c7` (feat)

## Files Created/Modified
- `src/app/api/repos/[id]/contents/route.ts` - Added ref query parameter support for branch-specific GitHub API calls
- `src/components/github-viewer/FileTreeBrowser.tsx` - Added defaultBranch/defaultBranchError props, effectiveBranch computation, warning banner, ref in all fetch calls
- `src/components/github-viewer/GitHubViewerPane.tsx` - Added defaultBranchError state, error classification in fetch catch, passes both props to FileTreeBrowser
- `src/components/projects/inline-github-viewer.tsx` - Added defaultBranchError state, error classification in fetch catch, passes both props to FileTreeBrowser

## Decisions Made
- Warning banner is informational only (no retry button) per user decision
- Error classification uses HTTP status codes and error message content to produce human-readable strings
- Generic fallback message shown when defaultBranch is undefined but no specific error was captured

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- FileTreeBrowser now correctly handles repos with any default branch (master, develop, main, etc.)
- Warning banner provides user feedback when branch detection fails
- Ready for Phase 8 file viewer work which builds on FileTreeBrowser

---
*Phase: 07-infrastructure-fixes*
*Completed: 2026-03-23*
