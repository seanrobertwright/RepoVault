---
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
plan: 02
subsystem: ui
tags: [react, github-api, pull-requests, react-query, inline-detail, react-diff-view]

requires:
  - phase: 10-thegridcn-ui-refactor-and-theming
    provides: "TheGridCN design system components and theme tokens"
provides:
  - "Inline PR detail view within slideout sheet"
  - "usePRDetailView aggregated hook composing PR data fetches"
  - "useAddPRComment mutation for general PR comments"
  - "PRDetail component with conversation/files/checks/review tabs"
affects: [15-01, 15-05, github-viewer]

tech-stack:
  added: []
  patterns:
    - "Content replacement pattern for inline detail views in tabs"
    - "Aggregated hook composing multiple React Query hooks"

key-files:
  created:
    - src/hooks/use-pr-detail.ts
    - src/components/pulls/pr-detail.tsx
  modified:
    - src/components/github-viewer/PullRequestsTab.tsx

key-decisions:
  - "Reuse Issues API for general PR comments (GitHub treats PR comments as issue comments)"
  - "Tab-based layout (conversation/files/checks/review) for PR detail sections"
  - "New PR button links to GitHub compare page externally rather than inline form"

patterns-established:
  - "Content replacement: selectedItem state + conditional return for inline detail views"

duration: 6min
completed: 2026-03-25
---

# Phase 15 Plan 02: PR Detail Inline View Summary

**Inline PR detail view with tabbed conversation/files/checks/review sections, reusing all existing PR sub-components**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-25T19:26:30Z
- **Completed:** 2026-03-25T19:33:01Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Aggregated PR detail hook composing 5 parallel queries (detail, files, reviews, comments, checks) plus comment mutation
- Full PR detail component with 4 tabs: conversation (timeline + merge + comment form), files (file list + diff viewer), checks, and review panel
- PullRequestsTab converted from Link-based navigation to inline detail view with content replacement pattern

## Task Commits

Each task was committed atomically:

1. **Task 1: PR detail hook and API routes** - `5cd1d5e` (feat)
2. **Task 2: PR detail component + wire into PullRequestsTab** - `f29eb1e` (feat)

## Files Created/Modified
- `src/hooks/use-pr-detail.ts` - Aggregated PR detail hook + useAddPRComment mutation
- `src/components/pulls/pr-detail.tsx` - Full PR detail component with tabbed layout
- `src/components/github-viewer/PullRequestsTab.tsx` - Converted to inline detail view pattern

## Decisions Made
- Used Issues API (`/api/github/issues/{number}/comments`) for general PR comments since GitHub treats PR comments as issue comments
- Chose tab-based layout (conversation/files/checks/review) to organize the different PR detail sections within limited slideout space
- Changed "New PR" button to link to GitHub compare page externally since PR creation involves branch selection that is better served by GitHub's native UI

## Deviations from Plan

None - plan executed exactly as written. The existing `use-pr.ts` hook file already had all individual data-fetching hooks the plan called for; the new `use-pr-detail.ts` composes them into the aggregated interface specified.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- PR detail view complete and ready for use
- Same content replacement pattern can be applied to Issues tab (plan 01)
- All existing PR sub-components (timeline, diff-viewer, file-list, merge-box, review-panel, checks) are reused without modification

## Self-Check: PASSED

All files verified present. All commits verified in git log.

---
*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Completed: 2026-03-25*
