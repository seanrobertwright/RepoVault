---
phase: 21-foundation-correctness-cost-safety
plan: 01
subsystem: sync
tags: [prisma, sqlite, github-cache, rate-limit, p-queue, token-refresh, pagination]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    provides: "cachedGitHubFetch SQLite tier, shared p-queue (queueFetch/queueGraphQL), pauseUntil, GitHubUnauthorizedError/GitHubRateLimitedError, GithubCache model, SyncJob.lastError"
  - phase: 20-front-door-security
    provides: "withGitHubToken token-refresh wrapper (refreshes only on GitHubUnauthorizedError)"
provides:
  - "GithubCache pagination + rate-limit columns (hasMore/link/rateLimitRemaining/rateLimitReset) — SQLite tier rehydrates real cursor state across a process restart"
  - "5 hot-path indexes: ChatMessage(sessionId,createdAt), ChatSession(userId), Comparison(userId), Repo(userId), SecurityReport(userId,createdAt)"
  - "REST 401 → GitHubUnauthorizedError so withGitHubToken refreshes + retries (previously only GraphQL 401 refreshed)"
  - "Exported GitHubCacheError + bare-429/403+Retry-After normalization for the queue catch"
  - "Reactive 429 handling in queueFetch/queueGraphQL: pauseUntil(reset*1000) → re-enqueue once → informational running lastError; pauseUntil extends to the later reset"
affects: [21-02, 21-03, 21-04, 21-06]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Additive Prisma migration applied via migrate resolve (baseline) + migrate deploy — NO bespoke apply-script (avoids the 17-01 _prisma_migrations drift)"
    - "REST x-ratelimit-reset / Retry-After are epoch SECONDS; multiply by 1000 before pauseUntil (which expects ms)"
    - "Retry-After (delta-seconds or HTTP-date) normalized to an epoch-seconds reset via parseRetryAfterSeconds"
    - "Process-global queue pause surfaces per-job state via SyncJob.updateMany({where:{status:running}}) + guarded startsWith('Rate limited') clear — status stays 'running'"

key-files:
  created:
    - "src/lib/__tests__/github-cache.test.ts"
    - "prisma/migrations/20260707154734_found01_06_cache_pagination_and_indexes/migration.sql"
  modified:
    - "prisma/schema.prisma"
    - "src/lib/github-cache.ts"
    - "src/lib/graph/sync/queue.ts"
    - "src/lib/graph/sync/__tests__/queue.test.ts"
    - "src/lib/graph/sync/__tests__/token.test.ts"
    - "src/lib/graph/__tests__/schema.test.ts"

key-decisions:
  - "Baselined the 10 pre-existing migrations via `prisma migrate resolve --applied` because the DB had all app tables but NO _prisma_migrations table at all (17-01 bespoke apply-script never created it) — reconciled history before applying the new migration"
  - "Hand-authored ADDITIVE `ALTER TABLE ADD COLUMN` migration (not Prisma's default RedefineTables rebuild) to avoid DROP TABLE on the live GithubCache data; index names match Prisma conventions so future migrate dev sees no drift"
  - "github-cache.ts committed as one atomic unit — its FOUND-01/02 (Task 2) and FOUND-04 429-normalization (Task 3) edits touch overlapping regions of the same file and could not be cleanly hunk-split without risking a broken partial commit"
  - "Included pauseUntil max-reset fix (Open Q #4): track module-level pauseResumeAtMs, clear+reschedule the resume timer when a later reset arrives while already paused"
  - "REST 401 fixture passes userId=undefined to cachedGitHubFetch so the SQLite tier is skipped, isolating the 401-refresh contract from prisma.githubCache"

patterns-established:
  - "Queue-level rate-limit retry wrapper runWithRateLimitRetry() catches GitHubCacheError(429), pauses, re-enqueues once, then throws GitHubRateLimitedError"

requirements-completed: [FOUND-01, FOUND-02, FOUND-04, FOUND-06]

# Metrics
duration: ~30min (spanned a session-limit interruption + resume)
completed: 2026-07-07
tasks: 3
files: 8
status: complete
---

# Phase 21 Plan 01: Sync-Path REST Reliability + Missing Indexes Summary

Fixed the three sync-path REST reliability bugs that silently undermined the Phase 16 "completed & verified" guarantees and added the five missing hot-path indexes — one additive Prisma migration plus edits to `github-cache.ts`/`queue.ts` with three failure-mode fixtures (restart-mid-sync, REST 401, 429-mid-batch).

## What Was Built

### Task 1 — Additive migration: GithubCache columns + 5 indexes (FOUND-01 schema, FOUND-06)
- Added `hasMore Boolean @default(false)`, `link String?`, `rateLimitRemaining Int @default(-1)`, `rateLimitReset Int @default(0)` to `GithubCache`.
- Added `@@index` on `ChatMessage(sessionId, createdAt)`, `ChatSession(userId)`, `Comparison(userId)`, `Repo(userId)`, `SecurityReport(userId, createdAt)`.
- Extended `schema.test.ts` to assert the 4 columns + 5 indexes.
- Commit: `f745503`

### Task 2 — SQLite tier rehydration + REST 401 refresh (FOUND-01, FOUND-02)
- `checkSqliteCache` now rehydrates the REAL persisted `hasMore/link/rateLimitRemaining/rateLimitReset` instead of hardcoded `false/null/-1/0`; `writeSqliteCache` persists them. A sync resumed after a restart no longer truncates to page 1 and "completes" a 100-commit graph.
- REST 401 now throws `GitHubUnauthorizedError` (before the generic `GitHubCacheError` branch) so `withGitHubToken` refreshes the token and retries — mirroring the GraphQL path.
- Fixtures: `github-cache.test.ts` (restart-mid-sync, new file) + `token.test.ts` (REST 401 via `cachedGitHubFetch`).
- Commits: `14e42e3` (RED tests), `50cd3ce` (GREEN — github-cache.ts).

### Task 3 — Reactive 429 + informational lastError + pauseUntil max-reset (FOUND-04)
- `queueFetch`/`queueGraphQL` wrap tasks in `runWithRateLimitRetry`: catch `GitHubCacheError(429)`, `pauseUntil((rateLimitReset ?? now) * 1000)`, re-enqueue once, then throw `GitHubRateLimitedError` if it recurs.
- On pause, set `SyncJob.lastError = "Rate limited, resuming at HH:MM"` on running jobs; on resume, guarded-clear (`startsWith: "Rate limited"`). Status stays `running` — the client distinguishes via the (status, lastError) tuple.
- `pauseUntil` now tracks `pauseResumeAtMs` and reschedules the resume timer when a later/longer reset arrives while already paused (Open Q #4).
- `github-cache.ts` also normalizes bare HTTP `429` / `403 + Retry-After` into a retryable `GitHubCacheError(429, reset)` via `parseRetryAfterSeconds` so secondary limits also trip the queue catch; `GitHubCacheError` is now exported.
- Fixtures: `queue.test.ts` (429 re-enqueue + informational lastError + max-reset extension).
- Commit: `ce41c2b`

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Missing `_prisma_migrations` table blocked all migrate commands**
- **Found during:** Task 1
- **Issue:** `prisma migrate status` reported all 10 migrations "not applied", yet the DB already had every app table. Direct inspection showed the DB had NO `_prisma_migrations` table at all — the 17-01 bespoke apply-script (`scripts/apply-migration-17-01.mjs`) never created/maintained it. Running `migrate dev`/`deploy` would have tried to recreate existing tables and failed.
- **Fix:** Checkpointed the WAL, then baselined all 10 existing migrations with `prisma migrate resolve --applied <name>` (creates `_prisma_migrations` and records them as applied without running SQL). `migrate status` then reported "Database schema is up to date". This is exactly the reconciliation path the plan anticipated ("`migrate resolve` to reconcile history") — no bespoke apply-script reintroduced.
- **Files modified:** none (DB metadata only)
- **Commit:** n/a (metadata reconciliation)

**2. [Plan-intent adjustment] Additive ALTER instead of Prisma's RedefineTables**
- `prisma migrate diff` proposed a full GithubCache table rebuild (CREATE new_ → INSERT → DROP → RENAME). Since all four columns are defaulted/nullable, I hand-authored plain `ALTER TABLE ADD COLUMN` statements to keep the migration truly additive and avoid a DROP TABLE on live cache data. Index names match Prisma's naming convention so future `migrate dev` detects no drift.

### Commit-boundary note
`github-cache.ts` carries both Task 2 (FOUND-01/02) and Task 3 (FOUND-04 429-normalization) edits in overlapping regions of the same file (the import hunk mixes the FOUND-02 `GitHubUnauthorizedError` import with the FOUND-04 `parseRetryAfterSeconds` helper). It was committed once (`50cd3ce`) rather than risk a broken partial hunk-split; the Task 3 queue-side edits are a separate commit (`ce41c2b`).

## Scope Boundary Respected
Touched only owned files: `prisma/schema.prisma`, `prisma/migrations/`, `src/lib/github-cache.ts`, `src/lib/graph/sync/queue.ts`, and their test files. Left untouched (owned by parallel agents / orchestrator): `src/lib/auth.ts` (stray `secret:` change), `src/app/(dashboard)/search/search-client.tsx`, `src/app/(dashboard)/trending/trending-client.tsx`, `src/components/rate-limit-notice.tsx` (21-02).

## Verification
- `npx prisma validate` → valid; `migrate status` → "Database schema is up to date" (11 migrations, reconciled — no bespoke apply-script).
- 4 affected test files green: `github-cache.test.ts`, `token.test.ts`, `queue.test.ts`, `schema.test.ts` (23 tests).
- Broader impacted suites green: `src/lib/graph/sync` + `src/lib/graph/__tests__` + `src/lib/__tests__` → 20 files / 106 tests passed.
- `tsc --noEmit` shows no type errors in any owned file.
- Three CONTEXT failure-mode fixtures landed and pass: restart-mid-sync (T2), REST 401 (T2), 429-mid-batch queue-half (T3).

## Known Stubs
None.

## Self-Check: PASSED
- Created files exist: `src/lib/__tests__/github-cache.test.ts`, `prisma/migrations/20260707154734_found01_06_cache_pagination_and_indexes/migration.sql` — FOUND.
- Commits exist: f745503, 14e42e3, 50cd3ce, ce41c2b — FOUND.
