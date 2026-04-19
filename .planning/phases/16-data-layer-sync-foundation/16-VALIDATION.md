---
phase: 16
slug: data-layer-sync-foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-18
---

# Phase 16 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest |
| **Config file** | vitest.config.ts |
| **Quick run command** | `npm run test -- --run src/lib/sync` |
| **Full suite command** | `npm run test -- --run` |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick run command for the touched module
- **After every plan wave:** Run full suite command
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

*Populated by planner — each plan task maps to a requirement and a verification command.*

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| TBD     | TBD  | TBD  | TBD         | TBD       | TBD               | TBD         | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/lib/sync/__tests__/sync-worker.test.ts` — stubs for SYNC-01..SYNC-12
- [ ] `src/lib/sync/__tests__/force-push-reconcile.test.ts` — stubs for SYNC-07
- [ ] `src/lib/github/__tests__/cached-github-graphql.test.ts` — stubs for SYNC-06
- [ ] `prisma/__tests__/wal-pragma.test.ts` — stubs for SYNC-01
- [ ] `src/lib/sync/__tests__/fixtures/` — canned GitHub REST + GraphQL responses
- [ ] Ensure `vitest` + `@vitest/coverage-v8` installed (already in devDependencies — verify)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `.db-shm` file present during heavy sync | Success Criterion 4 (WAL active) | Requires live OS-level file inspection during a real sync | Trigger a sync against a medium repo, `ls prisma/*.db-shm` while status=running, expect file to exist |
| Orphaned `running` job marked `failed` on Next.js restart | Success Criterion 3 | Requires process-kill-and-restart lifecycle | Start sync, `kill -9` Next.js mid-run, restart, `GET /api/sync/.../status` expects `status=failed` |
| 401 token refresh silently resumes | Success Criterion 4 | Requires expiring a real GitHub token mid-sync | Manually expire token (or mock), trigger sync, confirm completion with no user-surfaced error |
| Settings page persists `enableAiExplanations` + `graphStalenessMs` | Success Criterion 5 | Requires browser interaction | Open settings, toggle checkbox, change number, reload, verify values persist |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
