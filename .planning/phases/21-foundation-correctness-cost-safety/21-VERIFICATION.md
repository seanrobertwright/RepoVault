---
phase: 21-foundation-correctness-cost-safety
verified: 2026-07-08T02:00:00Z
status: passed
score: 6/6 success criteria verified; 12/12 requirements verified in code
behavior_unverified: 0
overrides_applied: 0
re_verification: null
---

# Phase 21: Foundation Correctness + Cost Safety Verification Report

**Phase Goal:** The v1.2 sync/classifier foundation behaves correctly under the failure modes it claims to handle — no silently truncated commit graphs, REST token refresh works, all GitHub traffic respects the shared rate-limit queue, and the classifier cannot double-spend or discard paid results — so Phases 23–24 build on a sound base.
**Verified:** 2026-07-08
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (Roadmap Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A sync started within the staleness window after a process restart fetches all pages — the SQLite cache tier returns real `hasMore`/`link`, never a truncated commit set | ✓ VERIFIED | `src/lib/github-cache.ts` `checkSqliteCache` (:222-243) rehydrates real `row.hasMore`/`row.link`/`row.rateLimitRemaining`/`row.rateLimitReset` from `GithubCache` instead of hardcoded sentinels; `writeSqliteCache` (:245-275) persists all 4 fields on both create/update. Schema carries the 4 columns (`prisma/schema.prisma:271-274`). Fixture `src/lib/__tests__/github-cache.test.ts` ("SQLite cache tier restart rehydration (FOUND-01)") asserts `hasMore === true` survives a simulated restart. Full suite green. |
| 2 | A 401 from a REST sync call triggers a token refresh and the sync resumes; a 429/secondary limit pauses the queue until reset and re-enqueues rather than failing the sync | ✓ VERIFIED | `github-cache.ts:158-160` throws `GitHubUnauthorizedError` on `response.status === 401` (mirrors the GraphQL path); `token.test.ts` ("refreshes when the REST path... throws on 401... FOUND-02") proves `withGitHubToken` catches it and retries. `queue.ts` `runWithRateLimitRetry` (:60-88) catches `GitHubCacheError(429)`, calls `pauseUntil(resetMs)`, re-enqueues once, then throws `GitHubRateLimitedError` on a second failure; `pauseUntil` (:114-128) tracks `pauseResumeAtMs` so a later reset extends the pause (not merely resets it). `queue.test.ts` has both a "pauses, records lastError, and re-enqueues once on a REST 429" case and an "extends an existing pause to the later reset" case — both green. |
| 3 | Running sync auto-trigger and a manual classify concurrently on the same repo results in each pending commit being submitted to the LLM at most once, and a batch paused by rate-limiting is not deleted by the watchdog | ✓ VERIFIED | `src/lib/graph/classifier/lock.ts` — DB-backed `ClassifierLock(repoId @id)` table, `$transaction` findUnique→create preflight, self-heal sweep. `classifier.ts:85-95` acquires the lock as the first await and no-ops (`llmBatches: 0`) if held; `finally` (:298-302) releases it. `orchestrator.test.ts` "COST-01 single-flight lock" fires two concurrent `runClassifier` calls on the same repo with an artificial 50ms hold in the mocked LLM call and asserts `invokePythonAgentMock` fires **at most once** and exactly 4 classification rows exist (no double-write) — this is a genuine concurrency proof, not a trivial assert. Watchdog cutoff raised 5min→65min (`watchdog.ts:19` `WATCHDOG_STALE_MS = 65 * 60 * 1000`); `watchdog.test.ts` has a dedicated "does NOT delete a 30-min-old batch paused by rate-limiting (429-mid-batch fixture)" case, green. |
| 4 | Bumping `CLASSIFYING_VERSION` re-classifies history once and then converges (reverts/merges are not re-pended every run) | ✓ VERIFIED | `deterministic.ts` `writeClassification` (:28-60) stamps `classifyingVersion: CLASSIFYING_VERSION` on **both** create and update (previously only the LLM path did this, leaving deterministic rows at the schema default forever). `deterministic.test.ts` seeds a stale version-0 row and re-classifies it, proving the update path (not just create) now stamps the version — the genuine regression the fix closes. `version.ts` leaf module avoids a `classifier.ts` ↔ `deterministic.ts` import cycle while keeping one source of truth. |
| 5 | The Python `/api/classify-commits` endpoint rejects a response whose SHAs don't match the request, and rejects an over-large batch | ✓ VERIFIED | `python-agent/main.py:685-754` `classify_commits` computes `requested`/`returned` SHA sets after a successful parse and raises `HTTPException(422, ...)` on mismatch, guarded by `except HTTPException: raise` so the 422 isn't swallowed by the parse-retry path. `models.py` — `ClassifyRequest.commits: conlist(CommitInput, max_length=MAX_COMMITS_PER_BATCH)` (=20, matching the TS `chunkCommits(_,20)` contract) plus `Field(max_length=...)` caps on message/explanation/filename/files/sha. `python-agent/test_classify.py` — 4/4 pytest green (mismatched-SHA→422, over-cap→422, over-long message→422, exact-match→200), independently re-run during this verification. |
| 6 | Syncing a fork whose history overlaps an already-synced upstream retains both repos' commits (composite `(repoId, sha)` PK); classification/layout/reachability stay correctly scoped per repo | ✓ VERIFIED | `prisma/schema.prisma` — `Commit` `@@id([repoId, sha])` (:403); `CommitParent` `@@id([repoId, childSha, parentSha])` with two composite FKs sharing one `repoId` column (:409-422); `CommitClassification`/`CommitLayout` `@@id([repoId, commitSha])` (:488-518); `PullRequestCommit` carries `repoId` + composite FK (:477-486). Hand-authored table-rebuild migration `20260707170000_found07_commit_composite_pk` applies `PRAGMA foreign_keys=OFF` + JOIN-based `repoId` backfill for all 4 child tables — reviewed in full, correct. `persist.ts`'s raw `INSERT OR IGNORE` now inserts `(repoId, sha, ...)` and `(repoId, childSha, parentSha, ...)` — the root fix. Every commit lookup site (`classifier.ts`, `deterministic.ts`, `watchdog.ts`, `enrich-prs.ts`, `reachability.ts`) uses `repoId_sha`/`repoId_commitSha` composite keys or a `repoId` filter. **Real-DB proof**: `src/lib/graph/sync/__tests__/fork-after-upstream.test.ts` drives the actual `persistCommits` against the live `dev.db` for an upstream then an overlapping fork and asserts both retain 3 commits + 2 parent edges each, the fork owns its own `(repoId, shared_x)` row, and a shared sha's classification is independent per repo (upstream classified, fork still `null`) — this is exactly the failure mode described in success criterion 6, exercised end-to-end rather than mocked. |

**Score:** 6/6 roadmap success criteria verified. 0 behavior-unverified.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|---|---|---|---|---|
| FOUND-01 | 21-01 | SQLite cache tier persists/rehydrates pagination + rate-limit | ✓ SATISFIED | `github-cache.ts` :186-243 (rehydrate), :245-275 (persist); `github-cache.test.ts` |
| FOUND-02 | 21-01 | REST 401 → `GitHubUnauthorizedError` → token refresh | ✓ SATISFIED | `github-cache.ts:158-160`; `token.test.ts` |
| FOUND-03 | 21-03 | GraphQL PR enrichment routed through shared `queueGraphQL` + `handleGraphQLRateLimit` | ✓ SATISFIED | `enrich-prs.ts:19,85-99`; 0 remaining direct `cachedGitHubGraphQL` calls (grep-confirmed); `enrich-prs.test.ts` |
| FOUND-04 | 21-01 | Reactive 429 → `pauseUntil(reset*1000)` → re-enqueue; later reset extends pause | ✓ SATISFIED | `queue.ts:60-128`; `queue.test.ts` |
| FOUND-05 | 21-02 | Typed rate-limited result replaces silent `return []`; user-visible chart-4 notice | ✓ SATISFIED | `github.ts:67-68,404-479`; routes forward `{rateLimited, resetAt}`; `rate-limit-notice.tsx` wired into both panels; human checkpoint approved (per 21-02-SUMMARY.md) |
| FOUND-06 | 21-01 | 5 missing indexes | ✓ SATISFIED | `schema.prisma` — `Repo`/`ChatSession`/`Comparison` `@@index([userId])`, `ChatMessage` `@@index([sessionId, createdAt])`, `SecurityReport` `@@index([userId, createdAt])` — all confirmed present |
| FOUND-07 | 21-06 | Commit composite `(repoId, sha)` PK propagated to 4 child tables + repo-scoped lookups | ✓ SATISFIED | schema + migration reviewed in full; `fork-after-upstream.test.ts` real-DB proof |
| COST-01 | 21-04 | Classifier single-flight guard (DB-backed) | ✓ SATISFIED | `classifier/lock.ts`; `classifier.ts:85-95,298-302`; `orchestrator.test.ts` concurrent fixture |
| COST-02 | 21-04 | Watchdog cutoff ≥ worst-case queue pause; missing-SHA re-pend decoupled from cutoff | ✓ SATISFIED | `watchdog.ts:19` (65min); `classifier.ts:220-230` (delete-based re-pend); `watchdog.test.ts` + `orchestrator.test.ts` fixtures |
| COST-03 | 21-05 | `classifyingVersion` written in both deterministic and LLM paths | ✓ SATISFIED | `deterministic.ts:44-58`; `deterministic.test.ts` update-path convergence case |
| COST-04 | 21-05 | Diff-fetch resilience, oldest-first merges, agent fetch timeout | ✓ SATISFIED | `classifier.ts:184-206` (`.catch` inside try), `:285` (`merges.reverse()`); `batch.ts:52` (`AbortSignal.timeout`); `orchestrator.test.ts`/`batch.test.ts` fixtures |
| COST-05 | 21-03 | Python endpoint rejects SHA mismatch + over-cap/over-long | ✓ SATISFIED | `main.py:706-732`; `models.py` `conlist`/`Field(max_length=...)`; `test_classify.py` 4/4 green (re-run during this verification) |

All 12 requirement IDs are implemented, traceable to their owning plan, and covered by a passing automated fixture.

### Required Artifacts

| Artifact | Expected | Status | Details |
|---|---|---|---|
| `prisma/schema.prisma` | GithubCache pagination fields, 5 indexes, composite Commit PK + 4 child-table FKs | ✓ VERIFIED | All fields/indexes/PKs confirmed present by direct read |
| `prisma/migrations/20260707154734_found01_06_...` | Additive migration for cache fields + indexes | ✓ VERIFIED | Exists, reconciled (`prisma migrate status` → up to date) |
| `prisma/migrations/20260707160000_cost01_classifier_lock` | ClassifierLock table | ✓ VERIFIED | Exists, reconciled |
| `prisma/migrations/20260707170000_found07_commit_composite_pk` | Table-rebuild for composite PK | ✓ VERIFIED | Exists; SQL reviewed — correct JOIN-based backfill, `PRAGMA foreign_keys=OFF` wrapper |
| `src/lib/github-cache.ts` | Rehydrate + 401 + 429 normalization | ✓ VERIFIED | Wired and tested |
| `src/lib/graph/sync/queue.ts` | Reactive 429 + max-reset pauseUntil | ✓ VERIFIED | Wired and tested |
| `src/lib/graph/sync/enrich-prs.ts` | queueGraphQL + handleGraphQLRateLimit | ✓ VERIFIED | 0 direct `cachedGitHubGraphQL` calls remain |
| `src/lib/github.ts` + routes | Typed rate-limited result | ✓ VERIFIED | Union type + route threading confirmed |
| `src/components/rate-limit-notice.tsx` | Shared countdown notice | ✓ VERIFIED | Tokens-only, drift-free countdown, wired into both panels |
| `src/lib/graph/classifier/lock.ts` | DB-backed single-flight lock | ✓ VERIFIED | Mirrors sync/lock.ts pattern correctly |
| `src/lib/graph/classifier/watchdog.ts` | 65-min cutoff | ✓ VERIFIED | `WATCHDOG_STALE_MS = 65 * 60 * 1000` |
| `src/lib/graph/classifier/deterministic.ts` | classifyingVersion stamp | ✓ VERIFIED | Both create + update branches |
| `src/lib/graph/classifier/batch.ts` | AbortSignal.timeout | ✓ VERIFIED | Env-overridable, 60s default |
| `python-agent/main.py` / `models.py` | SHA reconciliation + caps | ✓ VERIFIED | Both present and tested |
| `src/lib/graph/sync/persist.ts` | repoId-aware INSERT OR IGNORE | ✓ VERIFIED | Root fix confirmed |
| `src/lib/graph/sync/__tests__/fork-after-upstream.test.ts` | Real-DB retention fixture | ✓ VERIFIED | Drives real `persistCommits`, not mocked |

### Key Link Verification

| From | To | Via | Status |
|---|---|---|---|
| `github-cache.ts` writeSqliteCache | GithubCache row | persist hasMore/link/rate-limit | ✓ WIRED |
| `queue.ts` queueFetch/queueGraphQL catch | pauseUntil | 429 → resetMs → pauseUntil → re-enqueue | ✓ WIRED |
| `github-cache.ts` 401 branch | withGitHubToken | throw GitHubUnauthorizedError | ✓ WIRED |
| `enrich-prs.ts` | queueGraphQL + handleGraphQLRateLimit | replaced direct cachedGitHubGraphQL call | ✓ WIRED |
| `github.ts` search/trending catch | typed result | rateLimited:true on 403/429 | ✓ WIRED |
| search/trending panels | RateLimitNotice | render on `data.rateLimited` | ✓ WIRED |
| `classifier.ts` runClassifier | classifier/lock.ts | acquire first, release in finally | ✓ WIRED |
| `classifier/watchdog.ts` | delete-and-retry cutoff | raised to 65 min | ✓ WIRED |
| `deterministic.ts` writeClassification | CommitClassification row | classifyingVersion on create+update | ✓ WIRED |
| `persist.ts` INSERT OR IGNORE | Commit/CommitParent rows | (repoId, sha) / (repoId, childSha, parentSha) | ✓ WIRED |
| classifier/reachability/persist/enrich lookups | repo-scoped composite keys | repoId_sha / repoId_commitSha | ✓ WIRED |

### Behavioral Spot-Checks / Independent Re-Execution

| Check | Command | Result | Status |
|---|---|---|---|
| TypeScript compiles clean | `npx tsc --noEmit` | exit 0, no output | ✓ PASS |
| Full Vitest suite | `npx vitest run` | 61 files / **290/290 tests passed** | ✓ PASS |
| Python classifier boundary tests | `cd python-agent && python -m pytest test_classify.py -q` | **4/4 passed** (non-blocking Langfuse export 404 noted, does not affect exit code) | ✓ PASS |
| Prisma schema validity | `npx prisma validate` | valid | ✓ PASS |
| Migration reconciliation | `npx prisma migrate status` | "Database schema is up to date!" (13 migrations found) | ✓ PASS |

All of the above were independently re-run during this verification (not taken from SUMMARY.md claims).

### Anti-Patterns Found

Scanned every file touched across all 6 plans (`github-cache.ts`, `queue.ts`, `enrich-prs.ts`, `github.ts`, `rate-limit-notice.tsx`, `classifier.ts`, `deterministic.ts`, `watchdog.ts`, `lock.ts`, `batch.ts`, `persist.ts`, `reachability.ts`, `main.py`, `models.py`, `schema.prisma`) for `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER` markers.

**Result: none found.** No blockers, no warnings.

### Documentation Traceability Note (non-blocking)

`.planning/milestones/v1.3-REQUIREMENTS.md` still shows `FOUND-07`, `COST-01`, and `COST-02` as unchecked (`- [ ]`) even though:
- `21-04-SUMMARY.md` (`requirements-completed: [COST-01, COST-02]`) and `21-06-SUMMARY.md` (`requirements-completed: [FOUND-07]`) both claim completion,
- `ROADMAP.md` marks Phase 21 and all 6 of its plans complete, and
- this verification independently confirmed all three requirements are implemented and covered by passing tests in the codebase.

Root cause: the `docs(21-04)` (`a53b420`) and `docs(21-06)` (`d08e193`) completion commits updated `ROADMAP.md`/`STATE.md`/the plan SUMMARY but did not touch `v1.3-REQUIREMENTS.md` — unlike the `docs(21-01)`, `docs(21-02)`, and `docs(21-05)` completion commits, which did flip their requirements' checkboxes. This is a documentation-hygiene gap, not a functional gap — the underlying code and tests are sound. Recommend a follow-up doc-only commit to flip the 3 checkboxes to `[x]` so `v1.3-REQUIREMENTS.md` matches reality.

This does not change the phase verdict (the phase goal and all 6 success criteria are independently verified against the codebase, not against this tracking file), but is flagged so it doesn't silently propagate into milestone-close bookkeeping.

### Human Verification Required

None. FOUND-05's visual/interaction surface (chart-4 tone, live countdown, elapsed "Try again", 6-theme correctness) already went through its own blocking human checkpoint during 21-02 execution (approved, per 21-02-SUMMARY.md Task 3) — no outstanding visual verification remains for this phase.

### Gaps Summary

No gaps. All 6 roadmap success criteria and all 12 requirement IDs (FOUND-01…07, COST-01…05) are implemented in the codebase, wired end-to-end, and covered by passing automated tests — independently re-executed during this verification (tsc clean, 290/290 Vitest, 4/4 pytest, prisma validate/migrate status clean). The single finding is a documentation-tracking omission (3 unchecked requirement checkboxes in `v1.3-REQUIREMENTS.md` that don't match the verified reality) — flagged above as non-blocking.

---

_Verified: 2026-07-08_
_Verifier: Claude (gsd-verifier)_
