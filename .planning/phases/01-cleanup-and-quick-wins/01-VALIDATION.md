---
phase: 1
slug: cleanup-and-quick-wins
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-15
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | None detected — UI-only phase |
| **Config file** | none — no test framework installed |
| **Quick run command** | `npm run build` |
| **Full suite command** | `npm run build && npm run lint` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm run build`
- **After every plan wave:** Run `npm run build && npm run lint`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | CLEAN-01 | smoke | `curl -s -o /dev/null -w "%{http_code}" http://localhost:6809/terminal` | N/A | ⬜ pending |
| 01-02-01 | 02 | 1 | FILT-01 | manual-only | Visual: click starred stat, repo list filters | N/A | ⬜ pending |
| 01-02-02 | 02 | 1 | FILT-02 | manual-only | Visual: click forked stat, repo list filters | N/A | ⬜ pending |
| 01-02-03 | 02 | 1 | FILT-03 | manual-only | Visual: select language, repo list filters | N/A | ⬜ pending |
| 01-03-01 | 03 | 1 | COMP-01 | manual-only | Visual: "Data as of" label visible above comparison table | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- No test framework needed — all phase 1 requirements are UI-only
- `npm run build` serves as automated verification (catches type errors, missing imports, broken references)
- `npm run lint` catches unused imports from terminal cleanup

*Existing infrastructure covers all phase requirements via build + lint.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Starred count click filters repos | FILT-01 | Client-side UI interaction, no test framework | Click starred stat in stats bar, verify repo list shows only starred repos |
| Forked count click filters repos | FILT-02 | Client-side UI interaction, no test framework | Click forked stat in stats bar, verify repo list shows only forked repos |
| Language dropdown filters repos | FILT-03 | Client-side UI interaction, no test framework | Select language from dropdown, verify repo list filters to that language |
| Data freshness label visible | COMP-01 | Visual presentation, no test framework | Open comparison page, verify "Data as of: [relative] ([absolute])" appears above table |
| Terminal redirect works | CLEAN-01 | Redirect behavior | Navigate to /terminal, verify redirect to / with 308 status |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
