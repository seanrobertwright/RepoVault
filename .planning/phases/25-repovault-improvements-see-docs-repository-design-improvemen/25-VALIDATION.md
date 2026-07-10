---
phase: 25
slug: repovault-improvements-see-docs-repository-design-improvemen
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-07-10
---

# Phase 25 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> This is a **presentation-layer** phase — most changes are verified by component render assertions, typecheck, and build; a few need visual/manual confirmation.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (unit/component) + Playwright (e2e) |
| **Config file** | `vitest.config.*` + `playwright.config.*` (present in repo) |
| **Quick run command** | `npm test` (Vitest unit/component) |
| **Full suite command** | `npm test` then `npm run test:e2e` (Playwright) — confirm exact script names against `package.json` during Wave 0 |
| **Typecheck / build** | `npm run type-check` / `npm run build` (green build gates every visual change) |
| **Estimated runtime** | Vitest ~seconds; Playwright ~1–2 min |

> Note (from prior project learning): Vitest parallel file execution can deadlock libSQL writes (`fileParallelism: false` is set for DB-touching suites). Phase 25 changes are presentation-only and should not hit that path.

---

## Sampling Rate

- **After every task commit:** Run `npm test` (quick) + `npm run type-check`
- **After every plan wave:** Run full suite + `npm run build`
- **Before `/gsd-verify-work`:** Full suite green + clean build
- **Max feedback latency:** ~120 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 25-01-01 | 01 | 1 | D-01 | — | N/A (presentation) | unit/build | `npm test` / `npm run build` | ⬜ | ⬜ pending |
| 25-02-01 | 02 | 1 | D-02 | — | N/A | unit/build | `npm test` / `npm run build` | ⬜ | ⬜ pending |
| 25-03-01 | 03 | 1 | D-03 | — | N/A | component | `npm test` | ⬜ | ⬜ pending |

*Filled out by the planner's `<verify>` blocks and the executor at run time. Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Confirm exact `package.json` script names for Vitest + Playwright before writing `<verify>` commands.
- [ ] Component test harness for `stats-bar.tsx` / `repo-card.tsx` render assertions (D-03, D-05, D-06) — extend existing patterns if present.

*If none needed beyond confirmation: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Glow intensity reads as "Light" by default; strong glow only on primary action + active nav | D-01 | Perceptual/visual | Load app fresh (no stored glow pref), inspect dashboard/nav; compare against review §01 |
| Page titles render in Rajdhani sentence case, pixel font retained on logo wordmark | D-02 | Perceptual/visual | Visit each page; confirm title font ≠ Orbitron, logo font = Orbitron |
| "3 Issues" dev overlay no longer appears (or is repositioned per decision) | D-07 | Dev-only overlay, not in test DOM | Run `npm run dev`, confirm overlay behavior; confirm absent in `npm run build` production output |

*Visual findings should also get a Playwright screenshot/DOM assertion where practical.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
