---
phase: 21
slug: foundation-correctness-cost-safety
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-07
---

# Phase 21 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Derived from 21-RESEARCH.md §"Validation Architecture". This is a correctness/reliability
> phase — every fix must be proven by a Vitest fixture that simulates the ACTUAL failure mode
> (restart-mid-sync, REST 401, 429-mid-batch, concurrent sync+classify), per CONTEXT.md.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.0 (jsdom + `@vitejs/plugin-react`); Python agent uses pytest (`pytest>=8.0.0` confirmed in `python-agent/requirements.txt`) |
| **Config file** | `vitest.config.ts` (root) — `fileParallelism:false` (libSQL connection-level write serialization; do NOT change) |
| **Quick run command** | `npx vitest run <path>` (single file) |
| **Full suite command** | `npm test` (`vitest run`) — baseline 254/254 must stay green |
| **Estimated runtime** | Quick ~<30s per file; full suite ~minutes (serialized) |
| **Integration DB pattern** | live `dev.db` via `src/__tests__/helpers/db.ts` (`seedRepo`/`cleanupUser`) + raw `seedCommit` inserts |
| **Mock pattern** | `vi.hoisted()` + `vi.mock("@/lib/...")` per collaborator (see `sync/__tests__/orchestrator.test.ts:8-70`); sync fetchers accept injected `fetcher: typeof cachedGitHubFetch` (STATE 16-02); `__resetQueueForTests()` resets the shared queue in `beforeEach` |

---

## Sampling Rate

- **After every task commit:** Run the single `npx vitest run <file>` for the touched requirement (~<30s)
- **After every plan wave:** Run `npm test` (full suite, `fileParallelism:false` — deterministic)
- **Before `/gsd:verify-work`:** Full suite 254/254+ green, PLUS the four CONTEXT-mandated failure-mode fixtures (restart-mid-sync, REST 401, 429-mid-batch, concurrent sync+classify) all present and passing
- **Max feedback latency:** ~30 seconds (single-file quick run)

---

## Per-Task Verification Map

> Requirement → test seam mapping from RESEARCH.md, mapped to the plan breakdown.
> **File Exists** confirmed during planning (`ls` / `rlm_tree`): the three ❌ files below do NOT exist and are created in-plan (Nyquist: test-creation is the first step of each `tdd="true"` task).

| Req ID | Behavior | Test Type | Automated Command | File Exists | Plan | Task | Wave |
|--------|----------|-----------|-------------------|-------------|------|------|------|
| FOUND-01 | restart → SQLite tier preserves `hasMore`/`link`/rate-limit | unit/integration | `npx vitest run src/lib/__tests__/github-cache.test.ts` | ❌ CREATE in-plan | 21-01 | T2 | 1 |
| FOUND-02 | REST 401 → refresh + retry | unit | `npx vitest run src/lib/graph/sync/__tests__/token.test.ts` | ✅ extend | 21-01 | T2 | 1 |
| FOUND-03 | GraphQL enrich pauses via shared queue | unit | `npx vitest run src/lib/graph/sync/__tests__/enrich-prs.test.ts` | ✅ extend | 21-03 | T1 | 1 |
| FOUND-04 | 429 → pauseUntil + re-enqueue + informational lastError + max-reset | unit | `npx vitest run src/lib/graph/sync/__tests__/queue.test.ts` | ✅ extend | 21-01 | T3 | 1 |
| FOUND-05 | search/trending 403 → typed `{resetAt}` result | unit | `npx vitest run src/lib/__tests__/github.test.ts` | ❌ CREATE in-plan | 21-02 | T1 | 1 |
| FOUND-06 | missing indexes present after migration | schema | `npx vitest run src/lib/graph/__tests__/schema.test.ts` | ✅ extend / migration | 21-01 | T1 | 1 |
| COST-01 | concurrent runClassifier → one submit only | integration | `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts` | ✅ extend | 21-04 | T2 | 2 |
| COST-02 | paused-batch row survives watchdog + missing-SHA re-pend | integration | `npx vitest run src/lib/graph/classifier/__tests__/watchdog.test.ts` | ✅ extend (boundaries) | 21-04 | T3 | 2 |
| COST-03 | deterministic path writes classifyingVersion | unit | `npx vitest run src/lib/graph/classifier/__tests__/deterministic.test.ts` | ✅ extend | 21-05 | T1 | 3 |
| COST-04 | bad diff isolated / merge oldest-first / fetch timeout | unit | `npx vitest run src/lib/graph/classifier/__tests__/{orchestrator,batch}.test.ts` | ✅ extend | 21-05 | T2 | 3 |
| COST-05 | Python rejects mismatched SHAs + over-cap batch | unit (pytest) | `cd python-agent && python -m pytest test_classify.py` | ❌ CREATE in-plan | 21-03 | T2 | 1 |
| FOUND-07 | fork-after-upstream retains both commit graphs | integration | `npx vitest run src/lib/graph/sync/__tests__/orchestrator.test.ts` (new case) | ✅ extend | 21-06 | T3 | 4 |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky (execution updates status)*
*FOUND-07 resolved: requirement ID now exists in v1.3-REQUIREMENTS.md §Phase 21 and ROADMAP.md — covered by dedicated serialized plan 21-06.*

---

## CONTEXT-Mandated Failure-Mode Fixtures → Plan/Task

| Fixture | Requirement(s) | Plan | Task | Command |
|---------|----------------|------|------|---------|
| restart-mid-sync (SQLite tier rehydration) | FOUND-01 | 21-01 | T2 | `npx vitest run src/lib/__tests__/github-cache.test.ts` |
| REST 401 mid-sync (token refresh) | FOUND-02 | 21-01 | T2 | `npx vitest run src/lib/graph/sync/__tests__/token.test.ts` |
| 429-mid-batch (queue pause/resume) | FOUND-04 | 21-01 | T3 | `npx vitest run src/lib/graph/sync/__tests__/queue.test.ts` |
| 429-mid-batch (watchdog interaction — paused row survives) | COST-02 | 21-04 | T3 | `npx vitest run src/lib/graph/classifier/__tests__/watchdog.test.ts` |
| concurrent sync-trigger + manual-classify (single-flight) | COST-01 | 21-04 | T2 | `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts` |
| fork-after-upstream (composite PK) | FOUND-07 | 21-06 | T3 | `npx vitest run src/lib/graph/sync/__tests__/orchestrator.test.ts` |

---

## Wave 0 Requirements (test files created in-plan, test-first)

- [x] Confirmed ABSENT (create in-plan): `src/lib/__tests__/github-cache.test.ts` (FOUND-01, 21-01 T2), `src/lib/__tests__/github.test.ts` (FOUND-05, 21-02 T1), `python-agent/test_classify.py` (COST-05, 21-03 T2)
- [x] Confirmed PRESENT (extend): token/enrich-prs/queue/orchestrator(classifier)/watchdog/deterministic/batch/orchestrator(sync)/schema tests
- [x] `python-agent/requirements.txt` includes `pytest>=8.0.0` (runner confirmed)
- [ ] Migration fixtures: after FOUND-07 / FOUND-01 / FOUND-06 / COST-01 land, every commit-seeding helper (`db.ts`, per-test `seedCommit`) threads `repoId` into classification/layout/parent inserts (21-06 T3 sweeps the full suite)
- [ ] Shared-queue tests must call `__resetQueueForTests()` in `beforeEach` to avoid cross-test pause bleed (enforced in 21-01 T3, 21-03 T1, 21-05 T2)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Plan/Task | Test Instructions |
|----------|-------------|------------|-----------|-------------------|
| Rate-limit inline message + live countdown renders in search/trending panels | FOUND-05 (UI) | Visual/interaction behavior across 6 themes; the automated test covers the typed `{resetAt}` data contract, not the rendered countdown | 21-02 T3 (checkpoint:human-verify) | Trigger a real GitHub search rate limit (or stub the typed result), confirm the `chart-4` warning notice with `mm:ss` countdown appears in place of the empty-state, distinct from genuine-empty and genuine-error; verify countdown ticks and switches to "try again now" at zero |

*The one UI surface (FOUND-05) has a blocking human-verify checkpoint (21-02 T3); all backend/correctness behaviors have automated verification.*

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or a checkpoint (21-02 T3 is the sole human-verify; every code-producing task has an automated command)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (3 files created in-plan, test-first)
- [x] No watch-mode flags (use `vitest run`, never `vitest` watch)
- [x] Feedback latency < 30s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** ready for execution
