---
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
plan: 07
subsystem: ui
tags: [react, prisma, graphql, github-api, user-vault, contribution-graph]

requires:
  - phase: 15-01
    provides: GitHubViewerPane slideout sheet for repo viewing
provides:
  - FollowedUser Prisma model for persisting followed GitHub users
  - User Vault CRUD API at /api/user-vault
  - GitHub user search, profile, and contribution APIs
  - React Query hooks for all user vault operations
  - Dashboard Following section with profile panels
affects: [dashboard, github-viewer]

tech-stack:
  added: []
  patterns: [contribution-graph-svg, user-search-debounce, auto-suggest-from-vault]

key-files:
  created:
    - src/app/api/user-vault/route.ts
    - src/app/api/github/users/route.ts
    - src/app/api/github/users/[login]/contributions/route.ts
    - src/hooks/use-user-vault.ts
    - src/components/user-vault/user-search.tsx
    - src/components/user-vault/user-profile-panel.tsx
    - src/components/user-vault/followed-users-section.tsx
  modified:
    - prisma/schema.prisma
    - src/app/(dashboard)/dashboard-client.tsx

key-decisions:
  - "Contribution graph renders last 16 weeks as inline SVG with 10x10px cells"
  - "Auto-suggestions derived from vault repo owners (not contributors) for API efficiency"
  - "UserProfilePanel creates minimal RepoCardData for pinned repo clicks (viewer fetches full data)"

patterns-established:
  - "Contribution heatmap: inline SVG with rect elements colored by GitHub GraphQL color field"
  - "User search: debounced query with suggestion fallback when input is empty"

duration: 6min
completed: 2026-03-25
---

# Phase 15 Plan 07: User Vault Summary

**Follow GitHub users from Dashboard with profile panels showing contribution graphs, pinned repos, and bio via GraphQL**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-25T19:48:45Z
- **Completed:** 2026-03-25T19:54:48Z
- **Tasks:** 2
- **Files modified:** 9

## Accomplishments
- FollowedUser model persists followed users per account with unique constraint
- User search with debounced query and auto-suggestions from vault repo owners
- Profile panels show avatar, bio, contribution heatmap, pinned repos with language/stars
- Clicking a user's pinned repo opens the standard GitHubViewerPane slideout
- Following section integrated into Dashboard as collapsible sub-section

## Task Commits

Each task was committed atomically:

1. **Task 1: DB model + API routes for User Vault and GitHub users** - `a1e470b` (feat)
2. **Task 2: User Vault UI components + Dashboard integration** - `1d56126` (feat)

## Files Created/Modified
- `prisma/schema.prisma` - Added FollowedUser model with userId+login unique constraint
- `src/app/api/user-vault/route.ts` - CRUD API for follow/unfollow operations
- `src/app/api/github/users/route.ts` - Search, profile with pinned repos, and auto-suggest
- `src/app/api/github/users/[login]/contributions/route.ts` - GraphQL contribution calendar
- `src/hooks/use-user-vault.ts` - React Query hooks for all user vault operations
- `src/components/user-vault/user-search.tsx` - Search input with dropdown and follow buttons
- `src/components/user-vault/user-profile-panel.tsx` - Profile card with contribution graph and repos
- `src/components/user-vault/followed-users-section.tsx` - Collapsible dashboard section with grid
- `src/app/(dashboard)/dashboard-client.tsx` - Imported and rendered FollowedUsersSection

## Decisions Made
- Contribution graph renders last 16 weeks as inline SVG with 10x10px cells for card-width fit
- Auto-suggestions derived from vault repo owners (not individual contributors) for API call efficiency
- UserProfilePanel creates minimal RepoCardData for pinned repo clicks since GitHubViewerPane fetches full data
- Section collapsed by default when no followed users, auto-expands when users exist

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- User Vault feature complete and integrated into Dashboard
- GitHubViewerPane integration tested via TypeScript compilation
- Ready for Phase 15 Plan 08 (next wave)

---
*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Completed: 2026-03-25*
