---
phase: 16
slug: data-layer-sync-foundation
status: ready
nyquist_compliant: true
wave_0_complete: true
created: 2026-04-18
last_updated: 2026-04-20
---

# Phase 16 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Plans use inline TDD (per-task `tdd="true"` + `<behavior>`) — no separate Wave 0 stub-test layer is needed.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest `^4.1.0` |
| **Config file** | `vitest.config.ts` |
| **Setup file** | `src/__tests__/setup.ts` (jsdom global; node opt-in via `// @vitest-environment node` per file) |
| **Quick run command** | `npm run test -- --run src/lib/graph` |
| **API-route quick run** | `npm run test -- --run "src/app/api/sync"` (paths quoted — bracketed dynamic segments) |
| **Full suite command** | `npm run test -- --run` |
| **Estimated runtime (Phase 16 quick)** | ~25 seconds |
| **Estimated runtime (full suite)** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run the task's `<automated>` command from the Per-Task Verification Map below
- **After every plan completes:** Run the plan-level quick command (e.g., `npm run test -- --run src/lib/graph/sync/__tests__`)
- **After every wave merge:** `npm run test -- --run` (full suite)
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirements | Test Type | Automated Command | File Exists | Status |
|---------|------|------|--------------|-----------|-------------------|-------------|--------|
| 16-01-T1 | 16-01 | 1 | DATA-01, DATA-02 | unit (Prisma introspect + DB) | `npx prisma generate && npx prisma migrate dev --name add_graph_foundation && npm test -- --run src/lib/graph/__tests__/schema.test.ts src/lib/graph/__tests__/user-settings.test.ts` | created by task | ⬜ pending |
| 16-01-T2 | 16-01 | 1 | DATA-03 | integration (node env, runtime PRAGMA) | `npm test -- --run src/lib/__tests__/prisma-wal.test.ts` | created by task | ⬜ pending |
| 16-01-T3 | 16-01 | 1 | DATA-04 | unit (cache key + I/O) | `npm test -- --run src/lib/graph/__tests__/github-graphql-cache.test.ts` | created by task | ⬜ pending |
| 16-02-T1 | 16-02 | 2 | SYNC-02, SYNC-03, SYNC-05 | integration (mocked fetcher) | `npm test -- --run src/lib/graph/sync/__tests__/fetch-commits.test.ts src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts` | created by task | ⬜ pending |
| 16-02-T2 | 16-02 | 2 | SYNC-02, SYNC-06, SYNC-12, SYNC-05 | unit + integration (DB) | `npm test -- --run src/lib/graph/sync/__tests__/persist.test.ts src/lib/graph/sync/__tests__/reachability.test.ts src/lib/graph/sync/__tests__/lock.test.ts src/lib/graph/sync/__tests__/incremental.test.ts` | created by task | ⬜ pending |
| 16-03-T1 | 16-03 | 2 | SYNC-10, SYNC-11 | unit (counter + fake timers) | `npm test -- --run src/lib/graph/sync/__tests__/queue.test.ts src/lib/graph/sync/__tests__/ratelimit.test.ts` | created by task | ⬜ pending |
| 16-03-T2 | 16-03 | 2 | SYNC-04, SYNC-09 | unit (mocked fetch + Prisma) | `npm test -- --run src/lib/graph/sync/__tests__/token.test.ts src/lib/graph/sync/__tests__/enrich-prs.test.ts` | created by task | ⬜ pending |
| 16-04-T1 | 16-04 | 3 | SYNC-07, plus orchestrator composition + graphStalenessMs sentinel | unit + integration (mocked Plans 02/03) | `npm test -- --run src/lib/graph/sync/__tests__/recovery.test.ts src/lib/graph/sync/__tests__/orchestrator.test.ts src/lib/graph/sync/__tests__/auto-trigger.test.ts` | created by task | ⬜ pending |
| 16-04-T2 | 16-04 | 3 | SYNC-01, SYNC-08 | route handler tests (mocked auth + Prisma) | `npm test -- --run "src/app/api/sync/repo/[owner]/[name]/__tests__/route.test.ts" "src/app/api/sync/repo/[owner]/[name]/status/__tests__/route.test.ts"` | created by task | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

**Sampling continuity check:** Every task above ships with an automated command. No 3-consecutive-task gap exists.

---

## Plan-Level Quick Commands

For executor convenience after a plan completes — run the union of that plan's task commands:

| Plan | Quick Command |
|------|---------------|
| 16-01 | `npm test -- --run src/lib/__tests__/prisma-wal.test.ts src/lib/graph/__tests__/` |
| 16-02 | `npm test -- --run src/lib/graph/sync/__tests__/fetch-commits.test.ts src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts src/lib/graph/sync/__tests__/persist.test.ts src/lib/graph/sync/__tests__/reachability.test.ts src/lib/graph/sync/__tests__/lock.test.ts src/lib/graph/sync/__tests__/incremental.test.ts` |
| 16-03 | `npm test -- --run src/lib/graph/sync/__tests__/queue.test.ts src/lib/graph/sync/__tests__/ratelimit.test.ts src/lib/graph/sync/__tests__/token.test.ts src/lib/graph/sync/__tests__/enrich-prs.test.ts` |
| 16-04 | `npm test -- --run src/lib/graph/sync/__tests__/recovery.test.ts src/lib/graph/sync/__tests__/orchestrator.test.ts src/lib/graph/sync/__tests__/auto-trigger.test.ts "src/app/api/sync/repo/[owner]/[name]/__tests__/route.test.ts" "src/app/api/sync/repo/[owner]/[name]/status/__tests__/route.test.ts"` |

**IMPORTANT:** Quote any path containing `[`/`]` so bash does not glob-expand the brackets to nothing.

---

## TDD Posture

Every code-producing task in plans 16-01..16-04 sets `tdd="true"` with an explicit `<behavior>` block listing test cases. Test files are created alongside source files in the same task. There is **no separate Wave 0 stub-test layer** — that workflow is reserved for projects without inline TDD discipline.

Fixtures land in:
- `src/__tests__/fixtures/sync/octopus-merge.json` — 3-parent merge for `parentIndex` coverage (Plan 16-02)
- `src/__tests__/fixtures/sync/force-push.json` — old-vs-new tip BFS reconciliation (Plan 16-02)
- `src/__tests__/fixtures/github/commits-page-1.json` … `repo.json`, `branches.json`, `tags.json` — REST mocks (Plan 16-02)
- `src/__tests__/fixtures/github/associated-prs.json` — GraphQL PR enrichment fixture (Plan 16-03)

`@vitest/coverage-v8` is in devDependencies; coverage reporting is opt-in via `npm test -- --coverage` and not gated in CI for Phase 16.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `.db-shm` file present during heavy sync | Success Criterion 4 (WAL active end-to-end) | Filesystem side-effect of SQLite runtime; coordinating timing with the write path in a test is fragile | `npm run dev`; sign in; `curl -X POST http://localhost:3000/api/sync/repo/{owner}/{repo}` against a 500+ commit repo; while polling status shows `running`, run `ls prisma/*.db-shm` — file must exist |
| Orphaned `running` job marked `failed` on Next.js restart | Success Criterion 3 (SYNC-07 end-to-end) | Requires real process-kill lifecycle | Start a sync; mid-run `kill -9` the Next.js process; `npm run dev` again; `GET /api/sync/repo/{o}/{n}/status` returns `{status:"failed", lastError:"server restart"}` |
| 401 token refresh silently resumes | Success Criterion 4 (SYNC-09 end-to-end) | Requires expiring a real GitHub token mid-sync; GitHub OAuth tokens don't expire by default unless the GitHub App opts in (per RESEARCH.md §Pattern 5 caveat) | Manually expire / revoke token at GitHub; trigger sync; confirm sync completes (worker hits 401, `withGitHubToken` refreshes, retries, succeeds) with no user-visible error |
| 429 / X-RateLimit-Remaining=0 backoff resume | Success Criterion 4 (SYNC-10 end-to-end) | Requires real GitHub rate-limit exhaustion or a proxy that injects 429 | Use a mitm proxy to return 429 with `X-RateLimit-Reset` 30s in the future; trigger sync; observe queue pauses and resumes after 30s; job stays `running` (not `failed`) |
| Settings page persists `enableAiExplanations` + `graphStalenessMs` | Success Criterion 5 | Settings UI itself ships in Phase 19; in Phase 16 the schema fields exist but no UI surface — defer manual Settings UI testing to Phase 19 | (Phase 19 manual test) |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify (no MISSING references)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify (every task verified)
- [x] Inline TDD per task — no separate Wave 0 layer needed
- [x] No watch-mode flags in any `<automated>` command
- [x] Feedback latency < 60s per quick command, < 60s for full suite
- [x] `nyquist_compliant: true` set in frontmatter
- [x] All bracketed-segment paths (`[owner]`, `[name]`) are quoted in shell commands

**Approval:** ready for execution
