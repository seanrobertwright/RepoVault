---
phase: 17
slug: ai-commit-classifier
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-21
---

# Phase 17 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest (Next.js/TS) + pytest (Python agent, Wave 0 installs) |
| **Config file** | `vitest.config.ts` / `python-agent/pytest.ini` (Wave 0) |
| **Quick run command** | `npx vitest run --changed` |
| **Full suite command** | `npx vitest run && (cd python-agent && pytest)` |
| **Estimated runtime** | ~45 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick run command scoped to changed files
- **After every plan wave:** Run full suite command
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 45 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 17-01-XX | 01 | 1 | CLASS-01..11 | unit/integration | `npx vitest run src/lib/graph/classifier` + `cd python-agent && pytest tests/test_classify_commits.py` | ❌ W0 | ⬜ pending |
| 17-02-XX | 02 | 2 | CLASS-02..09 | integration | `npx vitest run src/lib/graph/classifier/orchestrator.test.ts` | ❌ W0 | ⬜ pending |
| 17-03-XX | 03 | 3 | SETTING-01 | component | `npx vitest run src/app/settings` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

*Planner will expand this map with concrete task IDs and exact test commands per task.*

---

## Wave 0 Requirements

- [ ] `src/lib/graph/classifier/__tests__/` — directory + unit test stubs for deterministic labelers (revert/merge)
- [ ] `src/lib/graph/classifier/__tests__/orchestrator.test.ts` — batch/cache/watchdog fixtures
- [ ] `python-agent/tests/test_classify_commits.py` — stub coverage for endpoint contract
- [ ] `python-agent/pytest.ini` + `pip install pytest` — install Python test framework (currently absent)
- [ ] `src/app/settings/__tests__/ai-features-section.test.tsx` — Settings toggle component test

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Cost runaway safety under real API | CLASS-07 | Requires live Anthropic API + cost tracking | Run classifier against fixture repo with 500 commits, verify daily cap halts batches and AIUsage rows sum < cap |
| Temperature-0 determinism | CLASS-11 | Requires real LLM roundtrip | Run same 20-commit batch twice, diff JSON outputs byte-for-byte |
| Kill-mid-batch watchdog recovery | CLASS-08 | Requires killing live process | SIGKILL python-agent mid-batch, wait 5min, verify rows returned to unclassified and next run picks them up |
| Settings toggle effect on token usage | SETTING-01 | Requires live LLM | Toggle OFF → run batch → verify zero explanation tokens; toggle ON → next batch produces explanations without reclassifying |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 45s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
