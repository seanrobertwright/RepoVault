---
phase: 24
slug: gitgowen-graph-ui
status: ready
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-09
---

# Phase 24 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Transposed from `24-RESEARCH.md` §"Validation Architecture".

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest `^4.1.0` (unit) + Playwright `^1.58.2` (e2e) |
| **Config file** | `vitest.config.ts` (jsdom default, `fileParallelism: false`, setup `src/__tests__/setup.ts`); `playwright.config.ts` (chromium, baseURL `http://localhost:6809`) |
| **Quick run command** | `npx vitest run src/components/graph` (or the specific new test file) |
| **Full suite command** | `npm test` (vitest run) + `npm run test:e2e` (playwright) |
| **Estimated runtime** | quick single-file ~2–5s; full vitest ~30–60s; e2e ~1–3 min |

> **Renderer testability boundary:** jsdom has no WebGL and limited Canvas2D. Unit-test **pure logic only** (culling math, layout×spacing, oklch→hex, semantic-zoom thresholds, badge JSON parsing, SHA validation). WebGL/canvas behavior (pan/zoom, leak-free lifecycle, perf, visual avatars/tooltips) is Playwright + manual/UAT (24-07). Node-env API-route tests use the `// @vitest-environment node` pragma per project convention.

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run <the-touched-test-file>` (fast, single file; the suite runs single-fork so keep scope tight)
- **After every plan wave:** Run `npm test` (full vitest) + `npm run test:e2e` for UI waves
- **Before `/gsd-verify-work`:** full vitest green + Playwright green, then the manual UAT close-out (24-07)
- **Max feedback latency:** keep per-commit feedback < ~10s by scoping to the touched file

---

## Per-Requirement Verification Map

| Req ID | Plan | Wave | Behavior | Test Type | Automated Command | File Exists |
|--------|------|------|----------|-----------|-------------------|-------------|
| GRAPH-01 | 24-01 | 1 | Graph tab navigable in viewer | e2e | `npm run test:e2e -- graph-nav.spec.ts` | ❌ Wave 0 |
| GRAPH-04 / GRAPH-13 / GRAPH-14 | 24-01 (04/13), 24-03/24-04 (14) | 1–3 | pan/zoom, leak-free lifecycle, perf | manual/UAT + e2e leak gate | canvas-count e2e gate (24-01 T3); perf is WebGL/manual | ❌ Wave 0 (e2e) / manual |
| SETTING-02 | 24-02 | 1 | `/api/settings/sync` GET/PUT `graphStalenessMs` | unit (node env) | `npx vitest run src/app/api/settings/sync/__tests__` | ⚠️ extend existing |
| GRAPH-03 | 24-03 | 2 | positions/edges × `LAYOUT_SPACING` → pixel coords | unit | `npx vitest run src/components/graph/use-graph-layout.test.ts` | ❌ Wave 0 |
| GRAPH-05 | 24-03 | 2 | Culling keeps ≤500 objects for row window | unit | `npx vitest run src/components/graph/use-viewport-cull.test.ts` | ❌ Wave 0 |
| GRAPH-08 / GRAPH-11 | 24-03 | 2 | default-branch-leftmost; oklch→hex + lane mod-5 cycling, in-place re-tint | unit (culori) | `npx vitest run src/components/graph/theme-colors.test.ts` | ❌ Wave 0 |
| GRAPH-06 / GRAPH-07 | 24-04 | 3 | branch chips / shape-distinct tag chips | unit + visual | `npx vitest run src/components/graph/chips` + `npm run test:e2e` (screenshot) | ❌ Wave 0 |
| GRAPH-09 | 24-04 | 3 | avatars w/ initials fallback | unit (url/allowlist) + visual | `npx vitest run src/components/graph/avatar-url.test.ts` | ❌ Wave 0 |
| GRAPH-10 / DRAWER-03 | 24-04 (10), 24-06 (03) | 3, 5 | parse `types`/`domains` JSON → fixed 11-type badge set | unit | `npx vitest run src/components/graph/badge-palette.test.ts` | ❌ Wave 0 |
| GRAPH-10 / D-17 | 24-04 | 3 | semantic-zoom threshold decides chip/badge visibility | unit | `npx vitest run src/components/graph/semantic-zoom.test.ts` | ❌ Wave 0 |
| GRAPH-02 / GRAPH-12 | 24-05 | 4 | progress skeleton; empty/rate-limit/network state copy; status polling | unit (hook + states) | `npx vitest run src/components/graph/use-graph-sync.test.tsx` | ❌ Wave 0 |
| DRAWER-01 / 02 / 09 | 24-06 | 5 | drawer open/close on dot click; detail sections | e2e | `npm run test:e2e -- graph-drawer.spec.ts` | ❌ Wave 0 |
| DRAWER-04 / 05 | 24-06 | 5 | copy-SHA; Esc close | e2e | `npm run test:e2e -- graph-drawer.spec.ts` | ❌ Wave 0 |
| DRAWER-06 / GRAPH-15 | 24-06 | 5 | `?c={sha}` write + open-on-load (validated SHA); dot/chip tooltips | unit (sha) + e2e | `npx vitest run src/components/graph/commit-sha.test.ts` + `npm run test:e2e -- graph-drawer.spec.ts` | ❌ Wave 0 |
| DRAWER-07 / 08 | 24-06 | 5 | AI explanation section; chip hover tooltip | unit + visual | `npx vitest run src/components/graph/tooltip-position.test.ts` | ❌ Wave 0 |
| GRAPH-11 / GRAPH-14 / SETTING-02 | 24-07 | 6 | real-repo authentic-history, 6-theme, perf, settings round-trip | manual UAT | `/gsd-verify-work` checklist (`24-UAT-CHECKLIST.md`) | manual |

*Status legend: ❌ Wave 0 = test file created during Wave 0 · ⚠️ extend existing · manual = human/UAT.*

---

## Wave 0 Requirements

- [ ] `src/components/graph/use-viewport-cull.test.ts` — GRAPH-05 culling math (≤500 window)
- [ ] `src/components/graph/use-graph-layout.test.ts` — GRAPH-03 grid→pixel mapping via `LAYOUT_SPACING`
- [ ] `src/components/graph/theme-colors.test.ts` — GRAPH-11 oklch→hex conversion + lane mod-5 cycling (use `culori` for determinism)
- [ ] `src/components/graph/semantic-zoom.test.ts` — D-17 threshold bands
- [ ] `src/components/graph/badge-palette.test.ts` — GRAPH-10/DRAWER-03 fixed 11-type JSON parse
- [ ] `src/components/graph/commit-sha.test.ts` — DRAWER-06/GRAPH-15 SHA validation/whitelist-resolve
- [ ] `e2e/graph-nav.spec.ts` — GRAPH-01 tab navigation
- [ ] `e2e/graph-drawer.spec.ts` — DRAWER-04/05/06 (copy-SHA, Esc, `?c=` round-trip + malformed-ignored)
- [ ] `e2e/graph-uat-smoke.spec.ts` — 24-07 pre-UAT gate (auth route mount + malformed/foreign `?c=` opens-no-drawer)
- [ ] Extend `src/app/api/settings/sync/__tests__/route.test.ts` — SETTING-02 `graphStalenessMs` GET/PUT
- [ ] Framework install: **none needed** (Vitest + Playwright already present)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Pan/zoom smoothness at thousands of commits; leak-free across Fast Refresh | GRAPH-04, GRAPH-13, GRAPH-14 | WebGL not automatable in jsdom (e2e leak-count gate covers part) | 24-07 perf UAT on ~2–5k and ~10k+ public repos; navigate-away-and-back leak check |
| Avatars, hover tooltips, chip/badge visual fidelity across 6 themes | GRAPH-09, GRAPH-15, DRAWER-08, GRAPH-11 | Visual correctness / theme recolor | 24-07 real-repo run: cycle all 6 synthwave themes, confirm in-place recolor + visual elements |
| Force-push reconciliation, kill-mid-sync WAL recovery, cost-cap trip | D-08/09/10, D-18, D-20 | Requires real/throwaway repo + destructive operations | 24-07 destructive scenarios on a prefix-guarded throwaway repo |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (confirmed by plan-checker, dimension 6)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (see Wave 0 Requirements)
- [x] No watch-mode flags (all commands use `vitest run` / `test:e2e`)
- [x] Feedback latency < ~10s (per-commit single-file scope)
- [x] `nyquist_compliant: true` set in frontmatter
- [ ] Wave 0 test files created (`wave_0_complete` flips true during execution)

**Approval:** pending — flips to `approved YYYY-MM-DD` at phase close via `/gsd-verify-work`
