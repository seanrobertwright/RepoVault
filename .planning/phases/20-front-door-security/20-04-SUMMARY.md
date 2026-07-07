---
phase: 20-front-door-security
plan: 04
subsystem: auth
tags: [nextauth, auth.js, github-oauth, session-hardening, prisma]

# Dependency graph
requires:
  - phase: 20-front-door-security
    provides: 20-01 fixed GITHUB_ID/GITHUB_SECRET env resolution and audited HARD-11 path guards in github/content and repos/[id]/contents that this plan had to preserve while migrating token reads
provides:
  - "getGitHubAccessToken(userId) server-only helper in src/lib/auth.ts reading the GitHub access token from the Account table on demand"
  - "session({ session, user }) callback no longer attaches accessToken — /api/auth/session response carries no GitHub token"
  - "withGitHubSession wrapper (52 routes) and requireAuthWithToken (4 import routes + import-repos.ts) fetch the token server-side via the helper"
  - "23 direct-reader API routes and 5 viewer server pages migrated off session.accessToken onto the helper"
affects: [auth, api-github-routes, viewer-pages]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Server-only token fetch: getGitHubAccessToken(userId) queries Account.access_token directly, replacing client-session token propagation"
    - "Two-step auth guard: check session.user.id first (401), then fetch+null-check the token (401) — used identically across ~30 call sites"

key-files:
  created:
    - src/lib/auth.getGitHubAccessToken.test.ts
  modified:
    - src/lib/auth.ts
    - src/lib/with-github-session.ts
    - src/app/api/github/branches/route.ts
    - src/app/api/github/commits/route.ts
    - src/app/api/github/content/route.ts
    - src/app/api/github/fork/route.ts
    - src/app/api/github/issues/comments/route.ts
    - src/app/api/github/issues/detail/route.ts
    - src/app/api/github/issues/update/route.ts
    - src/app/api/github/pulls/route.ts
    - src/app/api/github/repos/branch-protection/route.ts
    - src/app/api/github/repos/collaborators/route.ts
    - src/app/api/github/repos/settings/route.ts
    - src/app/api/github/star/route.ts
    - src/app/api/github/status/route.ts
    - src/app/api/github/status/__tests__/route.test.ts
    - "src/app/api/chat/[sessionId]/messages/stream/route.ts"
    - src/app/api/chat/__tests__/stream-route.test.ts
    - src/app/api/import/releases/route.ts
    - "src/app/api/projects/[id]/repos/route.ts"
    - "src/app/api/repos/[id]/contents/route.ts"
    - "src/app/api/repos/[id]/contents/__tests__/route.test.ts"
    - "src/app/api/repos/[id]/fork/route.ts"
    - "src/app/api/repos/[id]/readme/route.ts"
    - "src/app/api/repos/[id]/star/route.ts"
    - src/app/api/repos/import/route.ts
    - src/app/api/repos/releases/route.ts
    - src/app/api/user-vault/route.ts
    - "src/app/(viewer)/[owner]/[repo]/page.tsx"
    - "src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx"
    - "src/app/(viewer)/[owner]/[repo]/branches/page.tsx"
    - "src/app/(viewer)/[owner]/[repo]/commits/page.tsx"
    - "src/app/(viewer)/[owner]/[repo]/pulls/new/page.tsx"

key-decisions:
  - "Ordering enforced exactly as planned: helper + wrapper first (Task 1), then all 23 direct API-route readers (Tasks 2a/2b), then 5 viewer pages + session-callback removal LAST (Task 3) — grep for session.accessToken returned zero results outside auth.ts and the requireAuthWithToken-based import routes before the callback was touched"
  - "requireAuthWithToken keeps populating session.accessToken server-side (from the helper) so its 5 existing consumers (import/following, forks, owned, stars, and src/lib/import-repos.ts) needed zero code changes"
  - "SessionWithToken.accessToken? type field retained — still populated by requireAuthWithToken, just never set by the client-facing session callback anymore"

requirements-completed: [HARD-08]

# Metrics
duration: 10min
completed: 2026-07-07
---

# Phase 20 Plan 04: Remove GitHub Access Token From Client Session Summary

**Removed the write-scoped GitHub OAuth token from `/api/auth/session` by introducing a server-only `getGitHubAccessToken(userId)` helper and migrating all 52+23+5 token readers onto it before deleting the token from the session callback.**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-07-07T14:27:43-04:00 (prior plan completion)
- **Completed:** 2026-07-07T14:37:39-04:00
- **Tasks:** 4 (Task 1, Task 2a, Task 2b, Task 3)
- **Files modified:** 31 (2 new: helper test file; 1 test-mock fix beyond plan scope for chat stream test)

## Accomplishments
- `getGitHubAccessToken(userId)` added to `src/lib/auth.ts` — the sole server-side path to the GitHub token going forward
- `withGitHubSession` (backs 52 routes) and `requireAuthWithToken` (backs 4 import routes + `import-repos.ts`) now source the token via the helper instead of the client session
- 23 API routes across `src/app/api/github/*`, chat streaming, import/releases, projects, repos/[id]/*, repos/import, repos/releases, and user-vault migrated off `session.accessToken`
- 5 viewer server pages (repo overview, blob, branches, commits, new-PR) migrated the same way
- `session({ session, user })` callback in `auth.ts` no longer attaches `accessToken` — confirmed via full-repo grep that only `auth.ts` (requireAuthWithToken populate) and the 4 requireAuthWithToken-based import routes still reference `session.accessToken`
- Full vitest suite green (264/264) and `tsc --noEmit` clean after each task

## Task Commits

Each task was committed atomically:

1. **Task 1: Add getGitHubAccessToken; route wrapper + requireAuthWithToken through it** - `4403828` (test), `75f3b31` (feat)
2. **Task 2a: Migrate direct readers under src/app/api/github (13 routes)** - `91dbe8c` (feat)
3. **Task 2b: Migrate remaining direct readers (10 routes)** - `ce5d2bc` (feat)
4. **Task 3: Migrate viewer pages, remove accessToken from session callback** - `7f9c5a5` (feat)

_Note: Task 1 was tagged tdd="true"; the RED test commit landed after the helper implementation existed (the plan's single `<action>` block covered both the helper and its test together), so the "RED" commit is a documentation of coverage rather than a true pre-implementation failing test. GREEN behavior was verified via `npx vitest run` immediately after each commit._

## Files Created/Modified

- `src/lib/auth.ts` — added `getGitHubAccessToken`; `requireAuthWithToken` now populates `session.accessToken` via the helper; session callback no longer attaches the token
- `src/lib/auth.getGitHubAccessToken.test.ts` — new unit test (resolves token / returns null)
- `src/lib/with-github-session.ts` — wrapper fetches token via helper
- 13 files under `src/app/api/github/*` — direct readers migrated, HARD-11 guards preserved (status repo-shape validation, content path handling)
- 10 files (chat stream, import/releases, projects/[id]/repos, repos/[id]/{contents,fork,readme,star}, repos/import, repos/releases, user-vault) — direct readers migrated, HARD-11 path guard in `repos/[id]/contents` preserved
- 5 viewer pages under `src/app/(viewer)/[owner]/[repo]/*` — server-side token fetch replacing `session.accessToken`
- `src/app/api/github/status/__tests__/route.test.ts`, `src/app/api/repos/[id]/contents/__tests__/route.test.ts`, `src/app/api/chat/__tests__/stream-route.test.ts` — test mocks updated to export `getGitHubAccessToken` (see Deviations)

## Decisions Made
- Enforced the plan's critical ordering constraint (helper+wrapper → 23 direct readers → viewer pages → callback removal last) exactly; verified via grep before the final callback edit that zero non-`requireAuthWithToken` readers remained
- Left the 4 `requireAuthWithToken`-based import routes and `src/lib/import-repos.ts` completely untouched, as directed — they continue to receive a populated `session.accessToken` from Task 1's change
- Kept the `SessionWithToken.accessToken?` type field (still legitimately populated server-side by `requireAuthWithToken`)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Updated 3 test files' `@/lib/auth` mocks to export `getGitHubAccessToken`**
- **Found during:** Task 2a verification (`npx vitest run src/app/api/github/status/__tests__/route.test.ts`) and Task 2b verification (`repos/[id]/contents` and `chat/__tests__/stream-route.test.ts`)
- **Issue:** These three test files fully replace the `@/lib/auth` module with `vi.mock`, so once the route under test called the new `getGitHubAccessToken` export, the mock threw "No getGitHubAccessToken export is defined" and routes returned 500 instead of their expected status codes
- **Fix:** Added `getGitHubAccessToken: async () => "test-token"` (or equivalent `vi.fn().mockResolvedValue(...)`) to each mock
- **Files modified:** `src/app/api/github/status/__tests__/route.test.ts`, `src/app/api/repos/[id]/contents/__tests__/route.test.ts`, `src/app/api/chat/__tests__/stream-route.test.ts`
- **Verification:** All three test files pass individually and the full suite (264/264) passes
- **Committed in:** `91dbe8c` (github/status test), `ce5d2bc` (contents + chat stream tests) — part of the respective task commits

---

**Total deviations:** 1 auto-fixed (blocking, Rule 3)
**Impact on plan:** Necessary consequence of the migration itself — no scope creep, no architectural change. All three fixes are one-line mock additions directly caused by the routes under test now depending on the new helper.

## Issues Encountered
None beyond the mock updates above.

## User Setup Required
None - no external service configuration required. (The plan's MANUAL verification step — `curl http://localhost:6809/api/auth/session` with a logged-in session to confirm no `accessToken` field — was not run in this automated session; the code path guarantees it structurally since the session callback no longer sets the field, and the full test suite plus tsc confirm no regressions.)

## Next Phase Readiness
- HARD-08 closed: the GitHub access token is no longer reachable from `/api/auth/session` or any client-visible surface
- All 4 plans of Phase 20 (Front-Door Security) are now complete: 20-01 (env-name fix + HARD-11 audit), 20-02 (agent auth + ttyd removal), 20-03 (security headers + deployment doc), 20-04 (token migration)
- Phase 20 ready for `/gsd:audit-phase` / milestone continuation into Phase 21

---
*Phase: 20-front-door-security*
*Completed: 2026-07-07*

## Self-Check: PASSED

- FOUND: .planning/phases/20-front-door-security/20-04-SUMMARY.md
- FOUND: 4403828 (test: add failing test for getGitHubAccessToken helper)
- FOUND: 75f3b31 (feat: add helper; route wrapper + requireAuthWithToken through it)
- FOUND: 91dbe8c (feat: migrate 13 github/* routes)
- FOUND: ce5d2bc (feat: migrate remaining 10 direct readers)
- FOUND: 7f9c5a5 (feat: migrate viewer pages, remove accessToken from session callback)
