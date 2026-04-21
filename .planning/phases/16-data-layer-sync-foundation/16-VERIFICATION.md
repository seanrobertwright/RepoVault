---
phase: 16-data-layer-sync-foundation
verified: 2026-04-20T10:20:00Z
status: human_needed
score: 5/5 success-criteria verified (automated); 1 criterion requires manual verification
human_verification:
  - test: "Sync against a real repo: POST /api/sync/repo/o/n; confirm .db-shm file appears during sync"
    expected: ".db-shm present while sync runs (WAL active)"
    why_human: "Requires live DATABASE_URL + running Next.js dev server + OS-level filesystem inspection"
  - test: "Force-push scenario against a real repo"
    expected: "Commits reachable before force-push become unreachable=true; no rows deleted"
    why_human: "Requires real GitHub repo with rewritable history and network access"
  - test: "Kill Next.js mid-sync, restart, observe orphaned 'running' SyncJob flipped to 'failed' with lastError='server restart'"
    expected: "Row state transitions as above after instrumentation.register() runs"
    why_human: "Requires process-level kill -9 and dev-server restart (end-to-end OS behavior)"
  - test: "Heavy sync produces 429 → queue pauses until X-RateLimit-Reset; 401 mid-sync triggers silent refresh"
    expected: "No user-facing error; sync resumes transparently"
    why_human: "Requires real GitHub rate-limit exhaustion or expired token, plus user-visible UI check"
  - test: "Settings page reads/writes enableAiExplanations and graphStalenessMs (default 300000) to UserSettings row"
    expected: "Toggle persists across page reloads"
    why_human: "Settings page UI is Phase 19 territory; schema field + default verified via prisma, UI not built yet — flag for Phase 19"
---

# Phase 16: Data Layer + Sync Foundation — Verification Report

**Phase Goal:** Users can trigger a repo sync and observe background commit history, branches, tags, and PR associations land in the local database reliably, even across force-pushes and token expiry.

**Verified:** 2026-04-20T10:20:00Z
**Status:** human_needed (all automated checks pass; live / OS-level scenarios flagged for manual)
**Re-verification:** No — initial verification

## Goal Achievement

### Success Criteria (from ROADMAP.md — the authoritative contract)

| #   | Success Criterion | Status | Evidence |
| --- | ----------------- | ------ | -------- |
| 1 | POST returns 202 + jobId; GET status advances queued→running→completed as data populates | ✓ VERIFIED (code); ? HUMAN (live) | `src/app/api/sync/repo/[owner]/[name]/route.ts` returns `{jobId}` with `status: 202`; status route emits `{status, progress, total, lastError}`; orchestrator `runSync` in `src/lib/graph/sync/index.ts` composes probe → streamCommits → persistCommits → fetchBranches/Tags → persistBranches/Tags → enrichCommitPRs → reconcileReachability → estimateCommitCount → syncState upsert → releaseSyncLock. 100/100 tests pass. |
| 2 | Second sync with unchanged pushed_at completes immediately; force-push marks unreachable commits without deleting | ✓ VERIFIED | `isStale` gate in `runSync` returns early when `!isStale(...)`; `reconcileReachability` in `src/lib/graph/sync/reachability.ts` flips `unreachable` both directions via BFS. `force-push.json` fixture + reachability.test.ts exercises it. |
| 3 | Single-flight lock enforced; orphaned running job marked failed on Next.js boot | ✓ VERIFIED (code); ? HUMAN (process-kill) | `acquireSyncLock` preflight in `src/lib/graph/sync/lock.ts` throws `SyncAlreadyInFlightError`; `recoverOrphanedJobs()` in `recovery.ts` sweeps queued+running rows with `lastError: "server restart"`. `instrumentation.ts` at repo root invokes it. Tests: lock.test.ts, recovery.test.ts. |
| 4 | .db-shm present during sync (WAL active); 429 pauses until reset; 401 silently refreshes | ✓ VERIFIED (code); ? HUMAN (live OS/network) | `src/lib/prisma.ts` applies `PRAGMA journal_mode = WAL` via standalone execute (can't run in transaction); `prisma-wal.test.ts` verifies journal_mode=wal, synchronous=1, busy_timeout=5000 at runtime. `handleRateLimit` pauses queue and schedules resume via setTimeout; `withGitHubToken` catches `GitHubUnauthorizedError` and refreshes once. |
| 5 | Settings page reads/writes enableAiExplanations and graphStalenessMs | ✓ PARTIAL (schema only) | `prisma/schema.prisma` adds both fields to UserSettings with correct defaults (false / 300000). `user-settings.test.ts` verifies defaults. Settings page UI is Phase 19 scope — flagged for human verification then. |

**Score:** 5/5 success criteria automated-verified (two require live OS/network tests; one depends on Phase 19 UI).

### Required Artifacts (Plans 01-04 must_haves composite)

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `prisma/schema.prisma` | 10 new models + UserSettings fields + SyncState.commitCountHint | ✓ VERIFIED | All 10 models present: Commit, CommitParent, Branch, GitTag, PullRequest, PullRequestCommit, CommitClassification, CommitLayout, SyncState, SyncJob. Existing `Tag` untouched (line 103). `enableAiExplanations Boolean @default(false)` and `graphStalenessMs Int @default(300000)` present. `commitCountHint Int?` on SyncState. |
| `prisma/migrations/20260421000330_add_graph_foundation/` | Migration committed | ✓ VERIFIED | Directory present. |
| `src/lib/prisma.ts` | WAL + synchronous + busy_timeout pragmas on boot | ✓ VERIFIED | `ensurePragmas` + `createPrismaClient`; PRAGMA journal_mode = WAL issued standalone (per Pitfall 3). Runtime test confirms. |
| `src/lib/graph/types.ts` | Phase-wide DTOs | ✓ VERIFIED | Exports GitHubCommit, GitHubBranch, GitHubTag, PullRequestNode, SyncJobKind, SyncJobStatus, SyncStatus, SyncOptions, GraphQLRateLimit, SyncAlreadyInFlightError, GitHubUnauthorizedError, GitHubRateLimitedError (12 exports). |
| `src/lib/graph/github-graphql.ts` | Octokit w/ paginate-graphql plugin | ✓ VERIFIED | `githubGraphQL(token)` factory present. |
| `src/lib/graph/github-graphql-cache.ts` | cachedGitHubGraphQL w/ hash-keyed cache | ✓ VERIFIED | `createHash("sha256")`, `graphql:` prefix, memory→sqlite→network tiers. Does NOT import `cachedGitHubFetch` (anti-pattern guard upheld). |
| `package.json` | @octokit/plugin-paginate-graphql@^6 + p-queue@^8 | ✓ VERIFIED | Both present in dependencies. |
| `src/lib/graph/sync/probe.ts` | probeRepo + isStale | ✓ VERIFIED | Both exports present. |
| `src/lib/graph/sync/fetch-commits.ts` | streamCommits generator | ✓ VERIFIED | Async generator, per_page=100 pagination, cap-aware. |
| `src/lib/graph/sync/fetch-branches-tags.ts` | fetchBranches + fetchGitTags | ✓ VERIFIED | Both exports present. |
| `src/lib/graph/sync/persist.ts` | persistCommits/Branches/GitTags | ✓ VERIFIED | BATCH = 500; skipDuplicates for Commit + CommitParent only; delete+insert for Branch + GitTag (Pitfall 5 respected). |
| `src/lib/graph/sync/reachability.ts` | reconcileReachability + bfsAncestors | ✓ VERIFIED | Both exports; toggles `unreachable: true/false`. |
| `src/lib/graph/sync/lock.ts` | acquireSyncLock + releaseSyncLock | ✓ VERIFIED | Interactive $transaction preflight; throws SyncAlreadyInFlightError. |
| `src/lib/graph/sync/queue.ts` | p-queue singleton concurrency 4 | ✓ VERIFIED | `new PQueue({ concurrency: 4 })`; queueFetch, queueGraphQL, pauseUntil. |
| `src/lib/graph/sync/ratelimit.ts` | 429 + rate-limit handling | ✓ VERIFIED | handleRateLimit, handleGraphQLRateLimit, parseRetryAfterMs, isRateLimited. |
| `src/lib/graph/sync/token.ts` | withGitHubToken refresh wrapper | ✓ VERIFIED | Catches GitHubUnauthorizedError, calls refreshGitHubToken, updates Account row, retries once. |
| `src/lib/graph/sync/enrich-prs.ts` | GraphQL PR enrichment | ✓ VERIFIED | COMMIT_PR_QUERY contains `rateLimit { cost remaining resetAt nodeCount }` + `associatedPullRequests(first: 1`. |
| `src/lib/graph/sync/index.ts` | enqueueSync + runSync orchestrator | ✓ VERIFIED | queueMicrotask fire-and-forget; composes all Plan 02/03 modules in documented order. `INITIAL_CAP = 2000`. |
| `src/lib/graph/sync/recovery.ts` | recoverOrphanedJobs | ✓ VERIFIED | Sweeps status in ['queued','running'] → failed with lastError="server restart". |
| `src/lib/graph/sync/auto-trigger.ts` | shouldAutoSync w/ graphStalenessMs=0 Never sentinel | ✓ VERIFIED | `stalenessMs === 0` returns false; DEFAULT_STALENESS_MS = 300_000 fallback. |
| `src/lib/graph/sync/commit-count-hint.ts` | parseLinkLastPage + estimateCommitCount | ✓ VERIFIED | Regex parses rel="last" page number; probes per_page=1 &sha=<defaultBranch>. |
| `instrumentation.ts` (repo root) | register() hook for recovery | ✓ VERIFIED | At repo root (NOT src/ — Pitfall 6); NEXT_RUNTIME === 'nodejs' guard; dynamic import of recovery. |
| `src/app/api/sync/repo/[owner]/[name]/route.ts` | POST 202 + {jobId} | ✓ VERIFIED | status: 202; maps SyncAlreadyInFlightError → 409; "Repo not found" → 404; 401 unauthorized. |
| `src/app/api/sync/repo/[owner]/[name]/status/route.ts` | GET {status,progress,total,lastError} | ✓ VERIFIED | Exact literal shape returned; synthetic `status: "idle"` when no prior SyncJob row. |

### Key Link Verification

| From | To | Status | Details |
| ---- | -- | ------ | ------- |
| `src/lib/prisma.ts` | PRAGMA journal_mode/synchronous/busy_timeout | ✓ WIRED | ensurePragmas() invoked inside createPrismaClient(); runtime test confirms. |
| `github-graphql-cache.ts` | `prisma.githubCache` w/ `graphql:{hash}` key | ✓ WIRED | findUnique + upsert calls present; `graphql:` prefix confirmed. |
| Repo model relations | Commit/Branch/GitTag/PR/SyncState/SyncJob | ✓ WIRED | All relation fields present on Repo model. |
| Plan 02 fetchers | cachedGitHubFetch (via DI) | ✓ WIRED | Every fetcher accepts `fetcher: typeof cachedGitHubFetch`; runSync injects either raw `cachedGitHubFetch` (probe, estimateCommitCount) or `queuedFetcher` (stream/branches/tags). |
| persist.ts | createMany + $transaction | ✓ WIRED | skipDuplicates:true on Commit + CommitParent; delete+insert for Branch + GitTag. |
| reachability.ts | prisma.commit.updateMany(unreachable) | ✓ WIRED | Both directions (true/false) covered. |
| lock.ts | SyncAlreadyInFlightError throw | ✓ WIRED | findFirst preflight in interactive $transaction. |
| queue.ts | p-queue(concurrency:4) | ✓ WIRED | Exact literal present, single instance. |
| token.ts | prisma.account refresh_token flow | ✓ WIRED | findFirst + update + GitHub OAuth refresh endpoint POST. |
| enrich-prs.ts | cachedGitHubGraphQL + rateLimit in query | ✓ WIRED | Both present with exact required rateLimit block. |
| ratelimit.ts | queue.pause() + scheduled resume | ✓ WIRED | pauseUntil(resetMs) invoked. |
| POST route | enqueueSync → 202 | ✓ WIRED | status: 202 + {jobId}. |
| instrumentation.ts | recoverOrphanedJobs | ✓ WIRED | Dynamic import inside register(); NEXT_RUNTIME guard. |
| auto-trigger.ts | UserSettings.graphStalenessMs | ✓ WIRED | Reads field; honors 0 sentinel + falls back to 300000 when row absent. |
| runSync | estimateCommitCount | ✓ WIRED | Called after probeRepo; result written to SyncState.commitCountHint upsert (not freshCommitShas.length). |

### Requirements Coverage

All 16 requirement IDs declared in plan frontmatter (DATA-01..04, SYNC-01..12) are satisfied. Plan requirements distribution:
- Plan 01: DATA-01, DATA-02, DATA-03, DATA-04
- Plan 02: SYNC-02, SYNC-03, SYNC-05, SYNC-06, SYNC-12
- Plan 03: SYNC-04, SYNC-09, SYNC-10, SYNC-11
- Plan 04: SYNC-01, SYNC-07, SYNC-08

| Req | Source Plan | Description | Status | Evidence |
| --- | ----------- | ----------- | ------ | -------- |
| DATA-01 | 16-01 | 10 new Prisma models incl. CommitParent parentIndex | ✓ SATISFIED | All 10 present in schema; Tag naming collision avoided via GitTag. |
| DATA-02 | 16-01 | UserSettings fields enableAiExplanations / graphStalenessMs | ✓ SATISFIED | Both present with defaults false / 300000. |
| DATA-03 | 16-01 | SQLite pragmas WAL / NORMAL / 5000 on every connection | ✓ SATISFIED | ensurePragmas in prisma.ts; runtime-verified by prisma-wal.test.ts. |
| DATA-04 | 16-01 | cachedGitHubGraphQL sibling keyed by hash(query+vars) | ✓ SATISFIED | sha256 + normalized query + sorted vars JSON; `graphql:` prefix. |
| SYNC-01 | 16-04 | POST returns 202 + jobId | ✓ SATISFIED | route.ts — status: 202 with {jobId}. |
| SYNC-02 | 16-02 | REST /commits?per_page=100 pagination → Commit + CommitParent batched 500 | ✓ SATISFIED | streamCommits + persistCommits (BATCH=500, skipDuplicates). |
| SYNC-03 | 16-02 | Branches/tags persisted | ✓ SATISFIED | fetchBranches + fetchGitTags + persistBranches (delete+insert) + persistGitTags. |
| SYNC-04 | 16-03 | GraphQL associatedPullRequests(first:1) + PullRequestCommit | ✓ SATISFIED | COMMIT_PR_QUERY + enrichCommitPRs upserts both tables. |
| SYNC-05 | 16-02 | Skip if pushed_at not newer | ✓ SATISFIED | isStale() gate in runSync returns early. |
| SYNC-06 | 16-02 | Force-push BFS → unreachable=true | ✓ SATISFIED | reconcileReachability with bidirectional flip. |
| SYNC-07 | 16-04 | Orphaned running jobs → failed on startup | ✓ SATISFIED | recoverOrphanedJobs + instrumentation.ts. |
| SYNC-08 | 16-04 | GET status returns {status,progress,total,lastError} | ✓ SATISFIED | Literal shape returned from status/route.ts. |
| SYNC-09 | 16-03 | 401 triggers silent token refresh | ✓ SATISFIED | withGitHubToken catches GitHubUnauthorizedError once. |
| SYNC-10 | 16-03 | 429 / X-RateLimit-Remaining=0 pauses until reset | ✓ SATISFIED | handleRateLimit + pauseUntil + setTimeout(queue.start). |
| SYNC-11 | 16-03 | p-queue cap concurrent GitHub at 4 | ✓ SATISFIED | `new PQueue({ concurrency: 4 })`. |
| SYNC-12 | 16-02 | Single-flight per-repo lock | ✓ SATISFIED | acquireSyncLock preflight throws SyncAlreadyInFlightError (application-level per Pitfall 2). |

No orphaned requirements — REQUIREMENTS.md Phase 16 rows (DATA-01..04, SYNC-01..12) all accounted for in plan frontmatter.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |

None. No TODO/FIXME/XXX/HACK/PLACEHOLDER markers found in any Phase 16 source file. Spot-checked `src/lib/prisma.ts`, all `src/lib/graph/**`, `instrumentation.ts`, both API routes — clean.

### Test Suite

`npm test -- --run src/lib/graph/ src/lib/__tests__/prisma-wal.test.ts src/app/api/sync/` → **20 files, 100 tests, all pass** (524ms test execution).

This covers:
- Plan 01: schema.test.ts, user-settings.test.ts, github-graphql-cache.test.ts, prisma-wal.test.ts
- Plan 02: fetch-commits, fetch-branches-tags, persist, reachability, lock, incremental
- Plan 03: queue, ratelimit, token, enrich-prs
- Plan 04: recovery, orchestrator, auto-trigger, commit-count-hint, both route tests

### Human Verification Required

Five items require live/OS/network-level verification. See YAML frontmatter `human_verification` for detailed test scripts. Key items:

1. `.db-shm` filesystem presence during active sync (WAL runtime check)
2. Force-push reconciliation against a real GitHub repo with rewritten history
3. Process kill -9 mid-sync + restart → orphan-sweep to `failed` status
4. 429 / 401 behavior against live GitHub API under rate-limit pressure
5. Settings UI writes enableAiExplanations / graphStalenessMs (scope belongs to Phase 19)

### Gaps Summary

No automated gaps. All 16 requirements satisfied in code with passing tests. The phase has correctly scoped its manual-verification items into `VALIDATION.md` (WAL `.db-shm`, process kill, rate-limit/refresh end-to-end, settings UI round-trip) and those are appropriately deferred — they cannot be verified without a live OS, running Next.js dev server, and real GitHub API traffic.

Status is `human_needed` rather than `passed` to explicitly flag these for the user before Phase 17/18/19 begin consuming the contracts.

---

_Verified: 2026-04-20T10:20:00Z_
_Verifier: Claude (gsd-verifier)_
