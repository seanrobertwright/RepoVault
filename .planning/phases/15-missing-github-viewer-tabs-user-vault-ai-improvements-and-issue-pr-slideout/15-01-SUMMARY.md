---
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
plan: 01
subsystem: ui
tags: [react, github-viewer, scrollable-tabs, issue-detail, markdown, react-query]

requires:
  - phase: 08-in-pane-file-viewer
    provides: "FileContentPanel and content replacement pattern (selectedFile)"
  - phase: 10-thegridcn-ui-refactor-and-theming
    provides: "TheGridCN component library and theme tokens"
provides:
  - "Scrollable 13-tab bar in GitHubViewerPane"
  - "Inline issue detail view with comments, close/reopen, label management"
  - "Content replacement pattern for IssuesTab (selectedIssue state)"
affects: [15-02, 15-03, 15-04, 15-05]

tech-stack:
  added: []
  patterns:
    - "Scrollable tab bar with ResizeObserver and fade indicators"
    - "Content replacement via selectedIssue state (matching Code tab selectedFile pattern)"

key-files:
  created:
    - src/components/issues/issue-detail.tsx
  modified:
    - src/components/github-viewer/GitHubViewerPane.tsx
    - src/components/github-viewer/IssuesTab.tsx

key-decisions:
  - "Reused existing hooks in use-issues.ts instead of creating separate use-issue-detail.ts (hooks already complete)"
  - "Label dropdown opens upward (bottom-full) to avoid being clipped by sticky interaction bar"
  - "Fixed CSS class typos in IssuesTab filter buttons (double slashes like bg-chart-5//10)"

patterns-established:
  - "Scrollable tab bar: overflow-x-auto with hidden scrollbar, gradient fade overlays, chevron arrow buttons, ResizeObserver for indicator updates"
  - "Issue interaction: close/reopen via useUpdateIssue PATCH, label add/remove via labels array PATCH"

duration: 7min
completed: 2026-03-25
---

# Phase 15 Plan 01: Scrollable Tab Bar and Issue Detail View Summary

**13-tab scrollable tab bar with fade indicators, plus inline issue detail view with markdown body, comments, close/reopen, and label management**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-25T19:26:35Z
- **Completed:** 2026-03-25T19:33:57Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Tab bar expanded from 7 to 13 tabs with horizontal scroll, hidden scrollbar, and gradient fade indicators
- New tabs (Wiki, Actions, Projects, Security, Insights, Agents) show "Coming soon" placeholder
- Clicking an issue replaces the list with full detail view including markdown body, comments, labels
- Users can post comments, close/reopen issues, and add/remove labels inline

## Task Commits

Each task was committed atomically:

1. **Task 1: Scrollable tab bar + Issue detail hook and API** - `ad14789` (feat)
2. **Task 2: Issue detail component + wire into IssuesTab** - `a9eacea` (feat)

## Files Created/Modified
- `src/components/github-viewer/GitHubViewerPane.tsx` - Expanded Tab type to 13 values, scrollable tab container with fade/arrow indicators, placeholder content for new tabs
- `src/components/github-viewer/IssuesTab.tsx` - Added selectedIssue state, replaced Link navigation with button onClick, content replacement pattern for IssueDetail
- `src/components/issues/issue-detail.tsx` - Full issue detail view with back button, status badge, labels with remove, markdown body, comments list, comment form, close/reopen, add label dropdown

## Decisions Made
- Reused existing `useIssueDetail`, `useIssueComments`, `useCreateComment`, `useUpdateIssue`, `useLabels` hooks from `use-issues.ts` rather than creating a duplicate `use-issue-detail.ts` file -- all needed functionality was already present
- Label dropdown positioned above (bottom-full) the interaction bar to prevent clipping
- Fixed CSS class typos in IssuesTab.tsx (double slashes like `bg-chart-5//10` corrected to `bg-chart-5/10`)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Skipped creating use-issue-detail.ts (already exists)**
- **Found during:** Task 1
- **Issue:** Plan called for creating `src/hooks/use-issue-detail.ts` but `src/hooks/use-issues.ts` already exports `useIssueDetail`, `useIssueComments`, `useCreateComment`, `useUpdateIssue`, and `useLabels`
- **Fix:** Used existing hooks directly instead of creating duplicate file
- **Verification:** TypeScript compiles cleanly, all imports resolve

**2. [Rule 1 - Bug] Fixed CSS double-slash typos in IssuesTab**
- **Found during:** Task 2
- **Issue:** Multiple Tailwind classes had double slashes (e.g., `bg-chart-5//10`, `bg-ring//10`, `bg-primary//5`) which are invalid
- **Fix:** Corrected to single-slash opacity syntax (`bg-chart-5/10`, etc.)
- **Verification:** Build succeeds, classes render correctly

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug)
**Impact on plan:** Both deviations improved code quality. No scope creep.

## Issues Encountered
- Build cache corruption on first `npm run build` (ENOENT for .next temp file) -- resolved by cleaning .next directory

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Scrollable tab bar ready for 6 new tab implementations (Plans 02-05)
- Content replacement pattern established for PRs (Plan 02) and Commits (Plan 03)
- Issue detail reusable as reference for PR detail implementation

---
*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Completed: 2026-03-25*
