---
phase: 3
slug: embedded-github-views
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-16
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | None detected — no test files or test config in project |
| **Config file** | none — see Wave 0 |
| **Quick run command** | N/A |
| **Full suite command** | N/A |
| **Estimated runtime** | N/A (manual verification) |

---

## Sampling Rate

- **After every task commit:** Manual smoke test — open viewer for a repo, verify tab works
- **After every plan wave:** Check all 3 tabs + rate limit banner + "Load more" pagination
- **Before `/gsd:verify-work`:** All 5 success criteria from ROADMAP verified manually
- **Max feedback latency:** ~30 seconds (manual page load)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 1 | VIEW-07 | manual-only | Manual: open tab, re-open, check network tab for 304 | N/A | ⬜ pending |
| 03-01-02 | 01 | 1 | VIEW-01 | manual-only | Manual: open viewer, click Issues tab | N/A | ⬜ pending |
| 03-01-03 | 01 | 1 | VIEW-02 | manual-only | Manual: open viewer, click PRs tab | N/A | ⬜ pending |
| 03-01-04 | 01 | 1 | VIEW-03 | manual-only | Manual: open viewer, click Commits tab | N/A | ⬜ pending |
| 03-02-01 | 02 | 2 | VIEW-06 | manual-only | Manual: click "+ New Issue", verify GitHub opens | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

*Existing infrastructure covers all phase requirements — no test framework is configured in this project. All prior phases were verified manually. Setting up a test framework is outside this phase's scope.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Issues list renders with state badges | VIEW-01 | No test framework configured | Open viewer, click Issues tab, verify list with open/closed badges |
| PR list renders with state badges | VIEW-02 | No test framework configured | Open viewer, click PRs tab, verify list with state badges |
| Commits list shows SHA, message, author, date | VIEW-03 | No test framework configured | Open viewer, click Commits tab, verify columns present |
| Write actions link to GitHub | VIEW-06 | No test framework configured | Click "+ New Issue", verify GitHub opens in new tab |
| ETag caching works | VIEW-07 | Requires network inspection | Open tab, wait, re-open, check network tab for 304 responses |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
