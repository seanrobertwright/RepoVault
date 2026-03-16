---
phase: 5
slug: update-trending-repos-and-ai-scout
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-16
---

# Phase 5 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Manual testing (no test framework configured) |
| **Config file** | none |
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
| 05-01-01 | 01 | 1 | Trending filters | manual | `npm run build` | N/A | ⬜ pending |
| 05-01-02 | 01 | 1 | Language filter | manual | `npm run build` | N/A | ⬜ pending |
| 05-01-03 | 01 | 1 | For You / Explore sections | manual | `npm run build` | N/A | ⬜ pending |
| 05-01-04 | 01 | 1 | Fallback scoring | manual | `npm run build` | N/A | ⬜ pending |
| 05-01-05 | 01 | 1 | Timeout reduction | manual | `npm run build` | N/A | ⬜ pending |
| 05-02-01 | 02 | 2 | Thumbs feedback | manual | `npm run build` | N/A | ⬜ pending |
| 05-02-02 | 02 | 2 | Dismiss repo | manual | `npm run build` | N/A | ⬜ pending |
| 05-02-03 | 02 | 2 | Scout context | manual | `npm run build` | N/A | ⬜ pending |
| 05-02-04 | 02 | 2 | Collection labels | manual | `npm run build` | N/A | ⬜ pending |
| 05-02-05 | 02 | 2 | Action buttons | manual | `npm run build` | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Prisma migration for RecommendationFeedback and DismissedRepo tables
- [ ] No automated test infrastructure — all validation is manual + `npm run build`

*Existing build infrastructure covers type checking. No additional framework install needed.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Trending filters | Time window selector | UI interaction | Change filter, verify different results |
| Language filter | Language param filtering | UI interaction | Select language, verify filtered results |
| For You / Explore | Two sections with dedup | Visual verification | Check page structure, verify dedup |
| Fallback scoring | Results when Python agent off | Requires stopping external service | Stop Python agent, reload trending page |
| Timeout | Page doesn't hang >60s | Timing behavior | Stop Python agent, time the fallback |
| Thumbs feedback | Up/down persists | Stateful UI interaction | Click thumbs, refresh, verify stored |
| Dismiss repo | Dismissed repo hidden | Stateful UI interaction | Dismiss, refresh, verify gone |
| Scout context | Better suggestions | Qualitative assessment | Send scout query, check response quality |
| Collection labels | Labels on matching repos | Visual verification | Verify label appears for saved repos |
| Action buttons | Star/collection/compare | Multi-step UI | Click each action, verify behavior |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
