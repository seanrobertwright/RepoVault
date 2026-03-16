---
phase: 04
slug: polish-and-viewer-completion
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-16
---

# Phase 04 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | None detected — no test directory or config |
| **Config file** | none — Wave 0 installs |
| **Quick run command** | N/A |
| **Full suite command** | N/A |
| **Estimated runtime** | N/A (manual verification) |

---

## Sampling Rate

- **After every task commit:** Manual verification against acceptance criteria
- **After every plan wave:** Full manual walkthrough of all 3 requirements
- **Before `/gsd:verify-work`:** All success criteria verified manually
- **Max feedback latency:** N/A (manual)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | FILT-04 | manual | Manual: URL params serialize/deserialize | N/A | ⬜ pending |
| 04-01-02 | 01 | 1 | FILT-04 | manual | Manual: filters restore from URL on load | N/A | ⬜ pending |
| 04-01-03 | 01 | 1 | FILT-04 | manual | Manual: back button undoes filter change | N/A | ⬜ pending |
| 04-02-01 | 02 | 1 | VIEW-04 | manual | Manual: branch list loads in Management tab | N/A | ⬜ pending |
| 04-02-02 | 02 | 1 | VIEW-04 | manual | Manual: settings links hidden for non-owned | N/A | ⬜ pending |
| 04-03-01 | 03 | 1 | VIEW-05 | manual | Manual: github.dev button opens correct URL | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- No test infrastructure exists in this project. All verification is manual.
- URL param serialization/deserialization functions could be unit tested if a test framework were added, but adding test infra is out of scope for this phase.

*Existing infrastructure: None — all manual verification.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Filters restore from URL params | FILT-04 | No test framework; requires browser navigation | Navigate to URL with filter params, verify filters active |
| Back button undoes filter change | FILT-04 | Browser history interaction | Toggle filter, press back, verify previous state |
| Branch list loads in Management tab | VIEW-04 | UI component rendering | Open viewer, click Management tab, verify branch list |
| Settings links hidden for non-owned repos | VIEW-04 | Requires auth context | Open non-owned repo viewer, verify no settings links |
| github.dev button opens correct URL | VIEW-05 | External navigation | Click button, verify github.dev/{owner}/{repo} opens |

---

## Validation Sign-Off

- [ ] All tasks have manual verification instructions
- [ ] Sampling continuity: manual walkthrough per wave
- [ ] Wave 0: No test infra needed (all manual)
- [ ] No watch-mode flags
- [ ] Feedback latency: immediate (manual check)
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
