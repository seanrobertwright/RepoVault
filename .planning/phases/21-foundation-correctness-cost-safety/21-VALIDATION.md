---
phase: 21
slug: foundation-correctness-cost-safety
status: draft
nyquist_compliant: false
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
| **Framework** | Vitest 4.1.0 (jsdom + `@vitejs/plugin-react`); Python agent uses pytest (verify `python-agent/test_*.py` + pytest in requirements) |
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

> Requirement → test seam mapping from RESEARCH.md. Planner MUST fill the Task ID / Plan / Wave
> columns to match the actual plan breakdown and confirm the File Exists status during Wave 0.

| Req ID | Behavior | Test Type | Automated Command | File Exists | Status |
|--------|----------|-----------|-------------------|-------------|--------|
| FOUND-01 | restart → SQLite tier preserves `hasMore`/`link`/rate-limit | unit/integration | `npx vitest run src/lib/__tests__/github-cache.test.ts` | ❌ W0 (new/verify) | ⬜ pending |
| FOUND-02 | REST 401 → refresh + retry | unit | `npx vitest run src/lib/graph/sync/__tests__/token.test.ts` | ✅ extend | ⬜ pending |
| FOUND-03 | GraphQL enrich pauses via shared queue | unit | `npx vitest run src/lib/graph/sync/__tests__/enrich-prs.test.ts` | ✅ extend | ⬜ pending |
| FOUND-04 | 429 → pauseUntil + re-enqueue + informational lastError | unit | `npx vitest run src/lib/graph/sync/__tests__/queue.test.ts` | ✅ extend | ⬜ pending |
| FOUND-05 | search/trending 403 → typed `{resetAt}` result | unit | `npx vitest run src/lib/__tests__/github.test.ts` | ❌ W0 (verify/new) | ⬜ pending |
| FOUND-06 | missing indexes present after migration | schema | `npx vitest run src/lib/graph/__tests__/schema.test.ts` | ✅ extend / migration | ⬜ pending |
| COST-01 | concurrent runClassifier → one submit only | integration | `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts` | ✅ extend | ⬜ pending |
| COST-02 | paused-batch row survives watchdog | integration | `npx vitest run src/lib/graph/classifier/__tests__/watchdog.test.ts` | ✅ extend (boundaries) | ⬜ pending |
| COST-03 | deterministic path writes classifyingVersion | unit | `npx vitest run src/lib/graph/classifier/__tests__/deterministic.test.ts` | ✅ extend | ⬜ pending |
| COST-04 | bad diff isolated / merge oldest-first / fetch timeout | unit | `npx vitest run src/lib/graph/classifier/__tests__/{orchestrator,batch}.test.ts` | ✅ extend | ⬜ pending |
| COST-05 | Python rejects mismatched SHAs + over-cap batch | unit (pytest) | `cd python-agent && pytest` (verify runner) | ❓ verify | ⬜ pending |
| FOUND-07 | fork-after-upstream retains both commit graphs | integration | `npx vitest run src/lib/graph/sync/__tests__/orchestrator.test.ts` (new case) | ✅ extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*
*Note: FOUND-07 (composite `(repoId, sha)` PK) has no requirement ID in v1.3-REQUIREMENTS.md yet — planner must resolve (see Open Question 2 in RESEARCH.md).*

---

## Wave 0 Requirements

- [ ] `src/lib/__tests__/github-cache.test.ts` — restart/rehydration coverage for FOUND-01 (verify existence; create if absent)
- [ ] `src/lib/__tests__/github.test.ts` — typed rate-limit result for FOUND-05 (verify existence; create if absent)
- [ ] Confirm `python-agent` pytest runner + a test file for COST-05 (verify `python-agent/requirements*.txt` includes pytest)
- [ ] Migration fixtures: after FOUND-07 / FOUND-01 / FOUND-06 land, update every commit-seeding helper (`db.ts`, per-test `seedCommit`) to thread `repoId` into classification/layout/parent inserts
- [ ] Shared-queue tests must call `__resetQueueForTests()` in `beforeEach` to avoid cross-test pause bleed

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Rate-limit inline message + live countdown renders in search/trending panels | FOUND-05 (UI) | Visual/interaction behavior across 6 themes; the automated test covers the typed `{resetAt}` data contract, not the rendered countdown | Trigger a real GitHub search rate limit (or mock the typed result), confirm the `chart-4` warning notice with `mm:ss` countdown appears in place of the empty-state, distinct from genuine-empty and genuine-error states; verify countdown ticks down and switches to "try again now" at zero |

*The one UI surface (FOUND-05) has a manual visual check; all backend/correctness behaviors have automated verification.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags (use `vitest run`, never `vitest` watch)
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
