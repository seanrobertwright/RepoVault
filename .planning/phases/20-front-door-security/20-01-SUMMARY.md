---
phase: 20-front-door-security
plan: 01
subsystem: api
tags: [oauth, nextauth, prisma, next-server, vitest, path-traversal]

# Dependency graph
requires: []
provides:
  - "OAuth REST token refresh reading app-wide GITHUB_ID/GITHUB_SECRET env names (with legacy fallback)"
  - "Auth-guarded GET/PATCH/DELETE /api/collections/[id] and POST/DELETE /api/collections/[id]/repos"
  - "Path-traversal-safe GET /api/repos/[id]/contents proxy"
  - "Fan-out cap + shape validation on GET /api/github/status and GET /api/github/analytics"
  - "Tightened .dockerignore excluding *.db*, .planning, knowledge, daily from build context"
affects: [21-foundation-correctness-and-cost-safety, 20-02-agent-hardening, 20-03-deployment-hardening]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Inline auth() guard placed BEFORE the try block (not requireAuth(), which throws a NextResponse the surrounding catch would swallow into a 500)"
    - "Path segment split + reject any '..' segment + per-segment encodeURIComponent before building a GitHub contents URL"
    - "Fan-out cap (max 100) + regex shape validation (owner/repo) before any outbound GitHub call"

key-files:
  created:
    - src/app/api/collections/[id]/__tests__/route.test.ts
    - src/app/api/repos/[id]/contents/__tests__/route.test.ts
    - src/app/api/github/status/__tests__/route.test.ts
  modified:
    - src/lib/graph/sync/token.ts
    - src/lib/graph/sync/__tests__/token.test.ts
    - src/app/api/collections/[id]/route.ts
    - src/app/api/collections/[id]/repos/route.ts
    - src/app/api/repos/[id]/contents/route.ts
    - src/app/api/github/status/route.ts
    - src/app/api/github/analytics/route.ts
    - .dockerignore

key-decisions:
  - "token.ts prefers GITHUB_ID/GITHUB_SECRET (app-wide names used by src/lib/auth.ts) with a fallback to the legacy GITHUB_CLIENT_ID/GITHUB_CLIENT_SECRET names, so existing deployments using either naming convention keep working"
  - "src/app/api/github/content/route.ts and src/app/api/github/repos/contents/route.ts were audited per plan note but left untouched — both call Octokit REST methods (getContent/createOrUpdateFileContents/deleteFile) rather than raw string-interpolated GitHub URLs, so the traversal/encoding guard pattern does not apply"

patterns-established:
  - "Inline auth guard: `const session = (await auth()) as SessionWithToken | null; if (!session?.user?.id) return NextResponse.json({ error: \"Unauthorized\" }, { status: 401 });` placed outside/before the try block"

requirements-completed: [HARD-04, HARD-05, HARD-10, HARD-11]

# Metrics
duration: 8min (active work; elapsed wall-clock included a mid-plan pause/resume)
completed: 2026-07-07
---

# Phase 20 Plan 01: Front-Door Security Perimeter Fixes Summary

**Fixed the OAuth env-name mismatch, closed two unauthenticated collections endpoints, hardened path/fan-out handling on three GitHub proxy routes, and tightened the Docker build context — all via TDD with a green test for each fix.**

## Performance

- **Duration:** ~8 min active execution (four TDD/auto tasks across token refresh, auth guards, path/fan-out hardening, dockerignore)
- **Started:** 2026-07-07T15:51:22Z
- **Completed:** 2026-07-07T17:59:47Z
- **Tasks:** 4/4 completed
- **Files modified:** 11 (8 modified, 3 new test files)

## Accomplishments
- `refreshGitHubToken` now reads `GITHUB_ID`/`GITHUB_SECRET` (matching `src/lib/auth.ts`), with a fallback to the legacy `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` names — REST token refresh no longer throws "not configured" in a standard env (HARD-04)
- All five methods across the two orphan collections routes (`GET`/`PATCH`/`DELETE /api/collections/[id]`, `POST`/`DELETE /api/collections/[id]/repos`) now 401 without a valid session (HARD-05)
- `GET /api/repos/[id]/contents` rejects any `..` path segment with 400 before any GitHub call, and per-segment `encodeURIComponent`s legit nested paths (HARD-11)
- `GET /api/github/status` caps fan-out at 100 repos and validates `owner/repo` shape; `GET /api/github/analytics` validates owner/repo identifier shape (HARD-11)
- `.dockerignore` now excludes `*.db*`, `.planning`, `knowledge`, `daily` from the Docker build context (HARD-10, file portion)

## Task Commits

Each task was committed atomically (TDD tasks show RED then GREEN commits):

1. **Task 1: Fix OAuth env-name mismatch (HARD-04)**
   - `16eaabc` test: add failing test for GITHUB_ID/GITHUB_SECRET env resolution
   - `598338e` fix: read GITHUB_ID/GITHUB_SECRET in token refresh
2. **Task 2: Add auth to orphan collections routes (HARD-05)**
   - `8bbb4be` test: add failing 401 tests for orphan collections routes
   - `f95aaa2` feat: add auth guard to orphan collections routes
3. **Task 3: Encode path + cap fan-out on GitHub proxy routes (HARD-11)**
   - `a313c8d` test: add failing tests for path traversal and fan-out cap
   - `de29e02` feat: encode path + cap fan-out on GitHub proxy routes
4. **Task 4: Tighten .dockerignore (HARD-10 file portion)**
   - `5a757d9` chore: tighten .dockerignore to exclude DB + planning dirs

**Plan metadata:** (this commit, following SUMMARY/STATE/ROADMAP update)

## Files Created/Modified
- `src/lib/graph/sync/token.ts` - Reads GITHUB_ID/GITHUB_SECRET with legacy fallback
- `src/lib/graph/sync/__tests__/token.test.ts` - beforeEach sets new env names; added a fallback-path test
- `src/app/api/collections/[id]/route.ts` - Inline auth guard on GET/PATCH/DELETE
- `src/app/api/collections/[id]/repos/route.ts` - Inline auth guard on POST/DELETE
- `src/app/api/collections/[id]/__tests__/route.test.ts` - New: asserts 401 for all three methods
- `src/app/api/repos/[id]/contents/route.ts` - Segment split, `..` rejection, per-segment encodeURIComponent
- `src/app/api/repos/[id]/contents/__tests__/route.test.ts` - New: `..` → 400, legit nested path → 200
- `src/app/api/github/status/route.ts` - Fan-out cap (100) + owner/repo shape validation
- `src/app/api/github/status/__tests__/route.test.ts` - New: 101 repos → 400, malformed entry → 400
- `src/app/api/github/analytics/route.ts` - owner/repo identifier shape validation
- `.dockerignore` - Added `*.db*`, `.planning`, `knowledge`, `daily`

## Decisions Made
- Kept the `GITHUB_ID`/`GITHUB_SECRET` names primary (matching `src/lib/auth.ts`) with `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` as fallback, rather than a hard cutover, to avoid breaking any deployment still using the legacy names.
- Audited but left `src/app/api/github/content/route.ts` and `src/app/api/github/repos/contents/route.ts` untouched — they route through Octokit's REST client rather than raw string-interpolated URLs, so the traversal guard added elsewhere doesn't apply and forcing it in would be a no-op per the plan's explicit instruction.

## Deviations from Plan

None affecting scope or files. Two minor test-construction adjustments were needed to make the new tests actually exercise the routes (both within Task 3's own TDD loop, not separate rule-triggered fixes):
- Used `NextRequest` (from `next/server`) instead of a plain `Request` when constructing test requests for `contents` and `github/status`, since both routes read `request.nextUrl.searchParams`, which only exists on `NextRequest`.
- Added `beforeEach(() => fetchGitHubMock.mockReset())` in the contents route test to prevent call-count bleed between test cases.

**Total deviations:** 0 auto-fixed (Rule 1-4) — only test-harness corrections during the TDD RED/GREEN loop itself.
**Impact on plan:** None — plan's specified behavior, files, and acceptance criteria were implemented exactly as written.

## Issues Encountered

**Shared working directory / concurrent execution:** This phase's plans (20-01 through 20-04) appear to have executed concurrently in the same git working directory (interleaved commit history shows 20-02 and 20-03 commits landing between 20-01 commits). One `git add <2 files> && git commit` for Task 2 unexpectedly picked up unrelated staged changes from a concurrent process (python-agent shared-secret auth files) because those files were already staged in the shared index at commit time — the resulting commit `f95aaa2` contains both my intended collections-route changes and unrelated python-agent files. No content was lost or reverted (per git safety protocol, history was not rewritten), but the commit boundary is not clean for that one commit. All subsequent commits (Task 3, Task 4) were scoped with explicit `git commit -m "..." -- <paths>` pathspecs to prevent recurrence, and `git status` was checked before each commit thereafter to confirm no stray staged files.

## User Setup Required

None - no external service configuration required. (Note: the GitHub OAuth token rotation half of HARD-10 is a manual runbook step documented in Plan 20-03's deployment doc, not part of this plan.)

## Next Phase Readiness
- HARD-04, HARD-05, HARD-10 (file portion), and HARD-11 are closed; all four verification commands in the plan pass (targeted vitest suites green, `tsc --noEmit` clean, no `TODO: auth` remaining).
- Clean base for the harder cross-cutting refactors (HARD-06/07 agent+docker, HARD-08 token-off-session) targeted by sibling plans 20-02/20-03/20-04.
- Minor commit-boundary contamination noted above (`f95aaa2`) should be reviewed if a clean per-plan diff is needed for audit purposes; content is correct, only attribution/boundary is mixed.

---
*Phase: 20-front-door-security*
*Completed: 2026-07-07*

## Self-Check: PASSED

All 11 claimed files found on disk; all 7 claimed commit hashes found in `git log --all`.
