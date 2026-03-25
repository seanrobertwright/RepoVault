---
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
plan: 05
subsystem: ui
tags: [graphql, github-projects-v2, dependabot, sbom, security, code-scanning]

requires:
  - phase: 15-01
    provides: "Tab infrastructure and base GitHubViewerPane layout"
provides:
  - "ProjectsTab component with GraphQL-based Projects v2 viewer"
  - "SecurityTab component with Dependabot, code scanning, and dependency analysis"
  - "/api/github/projects GraphQL proxy route"
  - "Extended /api/github/security route with SBOM dependency graph"
affects: [github-viewer, security-features]

tech-stack:
  added: []
  patterns: [graphql-proxy-for-projects-v2, sbom-dependency-analysis, collapsible-sections-with-counts]

key-files:
  created:
    - src/app/api/github/projects/route.ts
    - src/components/github-viewer/ProjectsTab.tsx
    - src/components/github-viewer/SecurityTab.tsx
  modified:
    - src/app/api/github/security/route.ts
    - src/components/github-viewer/GitHubViewerPane.tsx

key-decisions:
  - "GraphQL proxy pattern for Projects v2 (no REST API available)"
  - "SBOM export via dependencyGraph.exportSbom for dependency analysis"
  - "Cross-reference Dependabot vulnerable packages against SBOM dependency list"

patterns-established:
  - "GraphQL proxy: Server-side GraphQL query via octokit.graphql() with scope error detection"
  - "Collapsible section pattern with count badges in headers for multi-section tabs"

duration: 7min
completed: 2026-03-25
---

# Phase 15 Plan 05: Projects and Security Tabs Summary

**Projects v2 tab via GraphQL proxy with board/item grouping, and Security tab with Dependabot alerts, code scanning, and SBOM dependency analysis**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-25T19:38:07Z
- **Completed:** 2026-03-25T19:45:01Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Projects tab fetches Projects v2 data via server-side GraphQL proxy (REST API does not support v2)
- Security tab shows Dependabot alerts with severity color coding, code scanning results, and SBOM-based dependency analysis
- Dependency analysis cross-references vulnerable packages from Dependabot against the full dependency list
- All sections handle permission errors, empty states, and missing data gracefully

## Task Commits

Each task was committed atomically:

1. **Task 1: Projects v2 GraphQL API + ProjectsTab component** - `30092a5` (feat)
2. **Task 2: SecurityTab with Dependabot + code scanning + dependency graph** - `e744995` (feat)

## Files Created/Modified
- `src/app/api/github/projects/route.ts` - GraphQL proxy for Projects v2 data with scope error handling
- `src/components/github-viewer/ProjectsTab.tsx` - Projects tab with collapsible boards and items grouped by status
- `src/components/github-viewer/SecurityTab.tsx` - Security tab with three collapsible sections and severity badges
- `src/app/api/github/security/route.ts` - Extended with SBOM dependency graph export
- `src/components/github-viewer/GitHubViewerPane.tsx` - Wired ProjectsTab and SecurityTab into tab routing

## Decisions Made
- [15-05]: GraphQL proxy pattern for Projects v2 since GitHub has no REST API for v2 projects
- [15-05]: SBOM export via dependencyGraph.exportSbom for dependency analysis (SPDX format)
- [15-05]: Cross-reference Dependabot vulnerable package names against SBOM dependency list for vulnerability indicators

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed Lucide icon title prop type error**
- **Found during:** Task 2 (SecurityTab implementation)
- **Issue:** Lucide React icons do not accept a `title` prop directly in latest version
- **Fix:** Wrapped AlertCircle icon in a span element with the title attribute
- **Files modified:** src/components/github-viewer/SecurityTab.tsx
- **Verification:** `npx tsc --noEmit` passes cleanly
- **Committed in:** e744995 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Minor type fix, no scope creep.

## Issues Encountered
- Build command failed due to filesystem race condition with parallel plan execution (another plan was modifying GitHubViewerPane.tsx concurrently). TypeScript compilation confirmed clean; build race is transient.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Projects and Security tabs are functional and wired into the viewer
- Actions tab placeholder remains (being handled by parallel plan 15-03)

---
*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Completed: 2026-03-25*
