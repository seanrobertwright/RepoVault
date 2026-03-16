---
phase: 04-polish-and-viewer-completion
plan: 01
subsystem: ui
tags: [github-api, branches, management-tab, github-dev, react]

requires:
  - phase: 03-embedded-github-views
    provides: GitHubViewerPane with 6 tabs, cachedGitHubFetch, github-info API
provides:
  - Branch list API proxy with ETag caching
  - ManagementTab component with branch list and settings deep-links
  - Management tab wired into GitHubViewerPane (7 tabs total)
  - github.dev shortcut button in Code tab
affects: [04-polish-and-viewer-completion]

tech-stack:
  added: []
  patterns: [ownership-gated UI sections via permissions.admin]

key-files:
  created:
    - src/app/api/github/branches/route.ts
    - src/components/github-viewer/ManagementTab.tsx
  modified:
    - src/components/github-viewer/GitHubViewerPane.tsx
    - src/components/github-viewer/FileTreeBrowser.tsx
    - src/app/api/repos/[id]/github-info/route.ts

key-decisions:
  - "Used permissions.admin from GitHub API to determine repo ownership for settings visibility"
  - "Added permissions field to github-info API response rather than separate ownership check endpoint"

patterns-established:
  - "Ownership-gated UI: check githubInfo.permissions.admin to conditionally render owner-only sections"

requirements-completed: [VIEW-04, VIEW-05]

duration: 2min
completed: 2026-03-16
---

# Phase 04 Plan 01: Management Tab and github.dev Button Summary

**Branch list API with default/protected badges, ownership-gated settings deep-links, and github.dev shortcut in Code tab**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-16T13:56:13Z
- **Completed:** 2026-03-16T13:58:55Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Branch list API route proxying GitHub branches with ETag caching
- ManagementTab component rendering branches with default (cyan) and protected (orange) badges
- Settings deep-links grid (General, Collaborators, Branch Rules, Danger Zone) conditionally shown for repo owners
- github.dev button in FileTreeBrowser header for one-click browser-based editing
- GitHubViewerPane now shows 7 tabs: README, Code, Issues, Pull Requests, Commits, Management, About

## Task Commits

Each task was committed atomically:

1. **Task 1: Create branches API route and ManagementTab component** - `efa0acb` (feat)
2. **Task 2: Wire Management tab into GitHubViewerPane and add github.dev button** - `40f79c5` (feat)

## Files Created/Modified
- `src/app/api/github/branches/route.ts` - Branch list proxy with ETag caching
- `src/components/github-viewer/ManagementTab.tsx` - Branch list + settings deep-links component
- `src/components/github-viewer/GitHubViewerPane.tsx` - Added Management tab, permissions to GitHubInfo
- `src/components/github-viewer/FileTreeBrowser.tsx` - Added github.dev button to breadcrumb header
- `src/app/api/repos/[id]/github-info/route.ts` - Added permissions field to API response

## Decisions Made
- Used `permissions.admin` from GitHub API response to determine repo ownership, rather than a separate endpoint or session comparison
- Extended the existing github-info API to include permissions rather than creating a new ownership-check endpoint

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Added permissions to github-info API response**
- **Found during:** Task 2 (Wiring Management tab)
- **Issue:** Plan referenced `githubInfo.permissions.admin` for isOwner but the github-info API did not include permissions
- **Fix:** Added permissions field mapping to `src/app/api/repos/[id]/github-info/route.ts`
- **Files modified:** src/app/api/repos/[id]/github-info/route.ts
- **Verification:** TypeScript compilation passes, permissions correctly typed
- **Committed in:** 40f79c5 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 missing critical)
**Impact on plan:** Essential for ownership detection. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Management tab complete, viewer now has full 7-tab feature set
- Ready for remaining phase 04 plans (URL filters, page wiring, polish)

## Self-Check: PASSED

All 5 files verified present. Both task commits (efa0acb, 40f79c5) confirmed in git log.

---
*Phase: 04-polish-and-viewer-completion*
*Completed: 2026-03-16*
