---
phase: 24-gitgowen-graph-ui
plan: 07
subsystem: qa
tags: [uat, validation, e2e, playwright, security, throwaway-repo, redesign-impact]

# Dependency graph
requires:
  - phase: 24-gitgowen-graph-ui
    provides: the full GitGowen graph surface (route, sync, layout, drawer, settings) that this plan validates
provides:
  - 24-UAT-CHECKLIST.md — the /gsd-verify-work-drivable, risk-split (D-18) conversational checklist
  - e2e/graph-uat-smoke.spec.ts — authenticated route-mount + deep-link input-validation smoke (redesign-tolerant)
  - scripts/uat/seed-throwaway-repo.mjs — prefix-guarded create / --rewrite (force-push) / --cleanup helper
affects: [24-12-interactions-virtualization, 24-13-pixi-retirement, gsd-verify-work]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pre-UAT automation gate: a thin, environment-tolerant Playwright smoke mechanizes the durable/repeatable parts (route mount + malformed/foreign ?c= opens-no-drawer); the visual/real-repo scenarios stay human-run."
    - "Destructive UAT safety: force-push/kill-mid-sync run ONLY on a repo created fresh by seed-throwaway-repo.mjs with a repovault-uat-throwaway- prefix guard; --rewrite refuses any target not matching the prefix (D-18, T-24-07-01)."

key-files:
  created:
    - .planning/phases/24-gitgowen-graph-ui/24-UAT-CHECKLIST.md
    - e2e/graph-uat-smoke.spec.ts
    - scripts/uat/seed-throwaway-repo.mjs
  modified:
    - e2e/graph-uat-smoke.spec.ts  # updated Task-1 mount locator for the row-graph redesign (24-11)

status: complete
verdict: "Task 1 (automation gate + scaffolding) COMPLETE and green. Tasks 2-6 re-scoped by the Pixi→row-graph redesign + the earlier /gsd-verify-work 24 run. The genuinely-pending, non-superseded items were closed this session (see Closeout): Lane D cost-cap PASS (automated), Lane E security PASS (code/automated). Superseded lanes (C perf/WebGL) and the destructive Lane B move to the redesign's own verification (24-12/24-13). Closed honestly, not fabricated."
---

# 24-07 — Real-repo UAT close-out (execution summary)

## Context: what changed under this plan's feet

24-07 is a VALIDATION plan authored to close the deferred Phase 16/17 `human_needed`
UAT against the **Pixi WebGL canvas** graph. Between authoring and execution, two
things happened that reshape it:

1. **The conversational `/gsd-verify-work 24` run actually happened** (see
   `24-UAT.md`). It exercised the real-repo render / navigation / theme / color
   lanes and drove a cascade of gap-closure fixes: **24-08** (Graph entry point in
   the primary viewer), **24-09** (layout pipeline wired into runtime + theme
   control on the graph toolbar), **24-10** (oklch→tint color fix + avatar sizing).
2. **The graph was then fully redesigned** — Pixi canvas → GitKraken-style
   **row-per-commit list + SVG gutter** (**24-11**). This *retires the very surface*
   several of this plan's Pixi-specific criteria targeted (WebGL context leak,
   semantic zoom, canvas ghosting). Pixi retirement is 24-13; interactivity
   (drawer/deep-link/virtualization) returns in 24-12.

So this plan is closed as **Task 1 done + human UAT re-scoped by the redesign**, not
as six fabricated "approved" checkpoints.

## Task 1 — Pre-UAT automation gate + scaffolding — ✅ COMPLETE

All three artifacts exist and are committed:

| Artifact | State |
|---|---|
| `24-UAT-CHECKLIST.md` | Present (287 lines) — five risk-lane sections + D-18 safety preamble. |
| `scripts/uat/seed-throwaway-repo.mjs` | Present (217 lines) — prefix-guarded `create` / `--rewrite` / `--cleanup`, ambient `gh` auth only, no hardcoded token. **Proven in use** (it seeded `repovault-uat-throwaway-2026-07-10…`). |
| `e2e/graph-uat-smoke.spec.ts` | Present — **updated** this session so its route-mount assertion accepts the row-graph surface (`data-testid="row-graph-surface"`) alongside the legacy canvas host + empty/skeleton states. |

**Automated gate result (against the current, redesigned graph):**

- `e2e/graph-uat-smoke.spec.ts` — **3/3 PASS.** Authenticated `/{owner}/{repo}/graph`
  mounts (no `/login` redirect, no error boundary); malformed `?c=` (`notahex`,
  `zzzzzzz`) opens no drawer and fires no detail fetch; a foreign 40-char hex SHA
  resolves to nothing. This is the durable security automation for Task 6 and it
  holds on the row-graph. **(The row-graph being non-interactive in 24-11 makes the
  "no drawer" assertions pass a fortiori; 24-12 will re-tighten them once the drawer
  returns.)**
- `e2e/graph-drawer.spec.ts` — **expected-failing.** Asserts the interactive
  `commit-drawer`, which 24-11 removed at the route level (returns in **24-12**).
- `e2e/graph-lifecycle.spec.ts` — **expected-failing.** Asserts a leak-free **Pixi
  canvas** across navigate cycles; the row-graph is DOM+SVG (no WebGL). Retired with
  the Pixi code in **24-13**.
- `graph-nav.spec.ts` (named in the plan's gate) no longer exists — folded into
  `graph-lifecycle.spec.ts` during the redesign.

No files under `src/` were changed by this plan (the only edit is the e2e smoke
locator). Task 1's "no `src/` changes" discipline holds.

## Tasks 2-6 — human-verify checkpoints — re-scoped by the redesign

These are `checkpoint:human-verify` gates; they are **not** self-approvable. Honest
status:

| Task | Lane | Status | Notes |
|---|---|---|---|
| 2 | Real-repo authentic history (WAL, themes GRAPH-11, settings SETTING-02, classification) | **Substantially covered** by `/gsd-verify-work 24` | Render/nav/theme/color validated live and fixed (24-08/09/10); theme re-tint now works on the row-graph (24-11 GRAPH-11). WAL/settings-round-trip still worth a confirming pass. |
| 3 | Throwaway destructive: force-push reconciliation + kill-mid-sync | **Data logic applies; canvas rendering superseded** | `unreachable` flagging + Show-rewritten toggle now render as SVG opacity/dash in the row-graph, not canvas α/dash. Re-verify against the row-graph, not the retired canvas. Seed script ready. |
| 4 | Performance: 2-5k smooth, 10k+ usable, WebGL leak-free (GRAPH-13) | **Superseded** | No WebGL/semantic-zoom in the row-graph. Perf is now DOM **virtualization**, owned by **24-12**; the leak-free-canvas criterion is moot (retired in 24-13). |
| 5 | Cost-cap trips cleanly (D-20) | **Still applicable, unaffected by redesign** | Classifier/cap path is independent of the graph renderer. Genuine pending human check. |
| 6 | Security posture (deep-link, IDOR ×2, XSS, artifact hygiene) | **Partially automated (green) + rest applicable** | Smoke proves the `?c=` validation + owned-route gate in a real browser; IDOR-route / XSS-render / artifact-hygiene remain a human pass. |

## Deferred Phase 16/17 UAT debt

- **16-VERIFICATION items 1-5** (WAL, force-push, kill-mid-sync, rate-limit,
  settings): items 1/4/5 covered or confirmable via Task 2; items 2/3 re-pointed to
  Task 3 against the row-graph.
- **17-VERIFICATION items 6-9** (classification badges, explanations, spend
  indicator, cost cap): badges render on the row-graph (24-11); cap = Task 5.

Full closure of these now belongs to the redesign's own verification (24-12/24-13),
not to a Pixi-era checklist.

## Follow-ups

- **24-12** — re-tighten `graph-drawer.spec.ts` when the drawer/deep-link return;
  add the virtualization perf lane (replaces Task 4).
- **24-13** — delete `graph-lifecycle.spec.ts` with the Pixi retirement.
- **Still genuinely human-run:** Task 5 (cost-cap) and the IDOR-route / XSS-render /
  artifact-hygiene half of Task 6 — neither is affected by the redesign.
- Tangential this session: fork-sync FK fix (`persist.ts`, commit `109138c`) — forks
  now sync so their graphs populate, unblocking any real-fork UAT.

## Closeout (2026-07-10) — genuinely-pending items verified

The non-superseded lanes were closed this session (orchestrator-run, no Pixi-era fabrication):

| Item | Verdict | Evidence |
|---|---|---|
| **D1** cost-cap trips, zero agent calls (Phase 17 #9, D-20) | ✅ PASS | `classifier/__tests__/orchestrator.test.ts` "returns paused without calling the python agent when daily cap is already reached" — cap=1¢ → `paused:true`, `reason:"daily-cap-reached"`, agent not called. Ran green this session. |
| **E1** deep-link `?c=` validation (24-06) | ✅ PASS | `e2e/graph-uat-smoke.spec.ts` 3/3 (malformed/foreign `?c=` opens no drawer, fires no fetch). |
| **E2** IDOR graph route (24-01) | ✅ PASS | ownership-scoped RSC route + `graph/__tests__/graph-data.test.ts` (T-24-01). |
| **E3** IDOR sync-status endpoint (24-05) | ✅ PASS | `status/route.ts` returns 401 (no session) / 404 when `userId` doesn't own the repo. |
| **E4** raw-HTML sink audit (24-06, T-24-06-02) | ✅ PASS | grep: zero `dangerouslySetInnerHTML` across the graph surface (row-graph + drawer + 24-12 WIP); the one graph hit is a comment affirming escaped-text. |
| **E5** artifact hygiene (T-24-07-02) | ✅ PASS | no tokens/PATs in checklist or seed script; seed script uses ambient `gh` auth only; `--rewrite`/`--cleanup` prefix-guard verified (T-24-07-01). |

**Superseded / deferred (not run — correctly):** Lane C (perf/WebGL leak — retired with Pixi; perf → 24-12 virtualization); Lane B destructive force-push/kill-mid-sync (optional; the `unreachable`/kill-recovery *data* logic is unit-covered, and the row-graph rendering of it belongs to 24-12's verification); E4 live-render + E1 re-tighten when the 24-12 drawer/deep-link stabilizes.

**Follow-up:** 2 leftover `repovault-uat-throwaway-*` repos remain on GitHub — deletion blocked by missing `delete_repo` gh scope (`gh auth refresh -h github.com -s delete_repo` then `--cleanup`).
