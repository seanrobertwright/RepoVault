---
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
plan: 03
subsystem: ui
tags: [react-diff-view, parse-diff, github-api, commits, inline-viewer]

requires:
  - phase: 15-01
    provides: "GitHub viewer tab infrastructure and pattern"
provides:
  - "Inline commit detail view with file-by-file diffs"
  - "Commit detail API route (/api/github/commits/[sha])"
  - "useCommitDetail React Query hook"
affects: [github-viewer, commits]

tech-stack:
  added: []
  patterns: ["Content replacement pattern (selectedCommit state) for inline detail views in tabs"]

key-files:
  created:
    - src/app/api/github/commits/[sha]/route.ts
    - src/hooks/use-commit-detail.ts
    - src/components/commits/commit-detail.tsx
  modified:
    - src/components/github-viewer/CommitsTab.tsx

key-decisions:
  - "Reused cyberpunk diff CSS from PR diff viewer (commit-diff class mirrors cyberpunk-diff)"
  - "Unified view only for commit diffs (no split toggle) to save space in 860px sheet"
  - "File list uses clickable pills that scroll to diff section"

patterns-established:
  - "Content replacement pattern for commit detail (matches PR detail pattern from 15-02)"

duration: 5min
completed: 2026-03-25
---

# Phase 15 Plan 03: Inline Commit Detail View Summary

**Inline commit detail with file-by-file diffs using react-diff-view, replacing GitHub link-out with content replacement pattern**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-25T19:38:01Z
- **Completed:** 2026-03-25T19:43:09Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Commit detail API route fetches single commit with metadata, stats, and file patches via Octokit
- Full inline diff rendering with collapsible file sections, additions/deletions coloring
- CommitsTab converted from link-out to inline detail view with back navigation

## Task Commits

Each task was committed atomically:

1. **Task 1: Commit detail API route + hook** - `8e82f1e` (feat)
2. **Task 2: Commit detail component + wire into CommitsTab** - `67ace50` (feat)

## Files Created/Modified
- `src/app/api/github/commits/[sha]/route.ts` - API route for single commit with file patches
- `src/hooks/use-commit-detail.ts` - React Query hook with typed CommitDetail/CommitFile interfaces
- `src/components/commits/commit-detail.tsx` - Full commit detail view with collapsible file diffs
- `src/components/github-viewer/CommitsTab.tsx` - Replaced link-out with selectedCommit content replacement

## Decisions Made
- Reused cyberpunk diff CSS from PR diff viewer (commit-diff class mirrors cyberpunk-diff) for visual consistency
- Unified view only for commit diffs (no split toggle) since the 860px sheet is narrow
- File list rendered as clickable pills that scroll to the corresponding diff section
- Simplified commit detail (no Shiki tokenization) -- react-diff-view's built-in rendering is sufficient and avoids client-side highlighting complexity

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Commit detail view complete and functional
- Pattern consistent with PR detail view from plan 15-02
- Ready for subsequent plans in wave 2

## Self-Check: PASSED

All 4 files verified present. Both task commits (8e82f1e, 67ace50) verified in git log.

---
*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Completed: 2026-03-25*
