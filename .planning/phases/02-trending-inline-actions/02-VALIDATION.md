---
phase: 2
slug: trending-inline-actions
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-15
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | None — no test framework installed |
| **Config file** | none — Wave 0 not adding framework |
| **Quick run command** | `npm run build` |
| **Full suite command** | `npm run build && npm run lint` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm run build`
- **After every plan wave:** Run `npm run build && npm run lint`
- **Before `/gsd:verify-work`:** Full suite must be green + manual browser testing
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | TREND-01 | build + manual | `npm run build` | N/A | ⬜ pending |
| 02-01-02 | 01 | 1 | TREND-02 | build + manual | `npm run build` | N/A | ⬜ pending |
| 02-01-03 | 01 | 1 | TREND-03 | build + manual | `npm run build` | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements. No test framework is installed in this project. Given it is a personal tool with no existing tests, adding a test framework is out of scope for this phase. Build verification (`npm run build`) serves as the primary automated check.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Star button toggles with optimistic update + revert on error | TREND-01 | UI interaction with API side effects, no test framework | Click star on trending card, verify count updates instantly, disconnect network and verify revert |
| Fork button with confirmation, disabled after success | TREND-02 | UI interaction with async GitHub API (202), no test framework | Click fork on trending card, confirm dialog, verify success message and button disabled state |
| Compare button navigates to /compare?add=owner/repo and repo loads | TREND-03 | Navigation + data fetching integration, no test framework | Click "Add to comparison" on trending card, verify redirect to /compare with repo pre-loaded |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
