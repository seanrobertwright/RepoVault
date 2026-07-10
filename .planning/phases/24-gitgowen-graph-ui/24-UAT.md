---
status: testing
phase: 24-gitgowen-graph-ui
source: [24-01-SUMMARY.md, 24-02-SUMMARY.md, 24-03-SUMMARY.md, 24-04-SUMMARY.md, 24-05-SUMMARY.md, 24-06-SUMMARY.md, 24-UAT-CHECKLIST.md]
started: 2026-07-10T13:56:31Z
updated: 2026-07-10T14:55:00Z
---

## Current Test

[paused — Lane A re-test #2: graph now RENDERS (layout fix confirmed: throwaway repo layout=9, classifications=9), but the canvas is colorless (oklch→gray fallback bug). Fixing before resuming.]

## Current Test (archived)

number: 1
name: Lane A — Real-repo authentic history (re-test #2; layout-pipeline + theme-control fixes landed via 24-09)
expected: |
  24-09 landed (automated tests green): (1) computeAndPersistLayout now runs after sync AND lazily on graph load when layout is missing/stale — a repo with synced commits now RENDERS instead of "0 commits"; (2) a compact ThemeSwitcher (6 theme dots) is now on the graph toolbar so themes can be changed while viewing the graph.
  Reload the app, open a repo WITH synced commits (the throwaway repo has 9), click Graph — on load the layout backfills. Then verify:
  A2 authentic render (lane dots, merge strokes, chips, avatars, badges); A3 type badge per dot; A5 change theme via the toolbar switcher → live canvas recolors in place, no flicker (GRAPH-11); A1 WAL .db-shm during Refresh; A4 AI explanation in drawer (Settings→AI, reachable via nav) + no re-run; A6 graphStalenessMs persists across reload; A7 rate-limit themed retry-at (opportunistic).
awaiting: user response

## Tests

### 1. Lane A — Real-repo authentic history
expected: A1 WAL .db-shm during sync; A2 authentic render (dots/strokes/chips/avatars/badges); A3 type badges on every dot; A4 AI explanation in drawer + no re-run of classified commits; A5 six-theme in-place recolor with no flicker (fixed badge colors constant); A6 graphStalenessMs preset survives reload; A7 rate-limit shows themed retry-at + self-recovers (opportunistic).
result: issue
reported: "Re-test #2 (after 24-08 nav + 24-09 layout/theme fixes): graph now RENDERS 9 commits (dots + strokes + 'main' chip). A5 PASS (theme switcher on toolbar works). A1 PASS (WAL .db-shm present during sync = WAL active; the checklist's 'gone when idle' was wrong — WAL files persist until checkpoint, this is correct). REMAINING: A2 'looks like shit' — colorless/gray dots+strokes, oversized overlapping avatar rings; A3 FAIL no type badges visible; A6 blocked — 'graph is colorless, stays white, no text'. A4 not tested."
severity: major
root_cause: "PRIMARY (confirmed): colorless canvas. Lane colors are oklch() (globals.css:37-41 per theme). cssColorToNumber (theme-colors.ts) converts non-hex via a Canvas2D fillStyle STRING round-trip that only accepts /^#[0-9a-f]{6}$/ output; Chrome does NOT serialize oklch()→#rrggbb through fillStyle, so every lane + chip + avatar-ring color falls to FALLBACK_LANE_COLOR (0x808080 gray) → the whole canvas renders gray/colorless. 24-03-SUMMARY explicitly deferred this exact oklch→hex path to UAT; UAT caught it. Fix: read the actual rendered pixel via Canvas2D getImageData (robust for oklch/hsl/named/any CSS color). SECONDARY: avatars 32px (AVATAR_RADIUS 16) at rowHeight 32 crowd/overlap; badges absent despite data present (CommitClassification=9 in DB) — rendering/visibility issue to investigate; 'no text' likely by-design (no inline commit labels; chips like 'main' DO render). POSITIVE: 24-09 layout fix confirmed on real data (throwaway repo CommitLayout backfilled 0→9)."
artifacts: ["src/components/graph/theme-colors.ts", "src/components/graph/scene/avatars.ts", "src/components/graph/scene/badges.ts", "src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx"]
missing: ["robust oklch→tint conversion (getImageData) so lane/chip/avatar colors render", "avatar sizing that doesn't crowd at default zoom", "visible type badges given classification data exists"]

resolved_gaps_note: "The two 24-09 gaps (layout never computed [BLOCKER]; theme control on graph [MAJOR]) are RESOLVED — confirmed live: graph renders, layout backfilled 0→9, theme switcher present + working (A5 pass)."

### 2. Lane B — Throwaway-repo destructive (force-push reconciliation, ghost toggle, kill-mid-sync)
expected: Throwaway repo ONLY (seed via scripts/uat/seed-throwaway-repo.mjs). B1 force-push → pre-force commits NOT deleted, flagged unreachable=true. B2 "Show rewritten history" ON = ghosted (α≈0.35 + dashed) but still clickable (drawer opens, ?c= written); OFF hides; toggle resets to OFF on revisit. B3 kill dev process mid-sync → on restart the orphaned running SyncJob swept to failed (lastError="server restart"), graph loads uncorrupted, fresh sync completes. B4 confirm only the prefix-guarded throwaway repo was touched, then --cleanup.
result: issue
reported: "fail - I can't check the graph - there is no link / route. Repo opened via the dashboard slide-in viewer (GitHubViewerPane) shows tabs README/Code/Issues/Pull Requests/Commits/Wiki/Actions/Projects/Security/Insights/Agents/Management/About — no Graph tab."
severity: major
root_cause: "GitGowen Graph tab + route were wired into the route-based viewer src/app/(viewer)/[owner]/[repo]/layout.tsx (line 81-82, renders tabs at line 165), but the PRIMARY repo viewer users actually use is the slide-in pane src/components/github-viewer/GitHubViewerPane.tsx (rendered from dashboard-client, collections, projects, all-repos, trending, user-vault, scout-chat). GitHubViewerPane has 13 internal client-state tabs (Tab union at line 65, tabs array at line 232-246) and NO graph entry/reference. The route /{owner}/{repo}/graph works via direct URL, but is undiscoverable from the pane. Fix: surface the graph from GitHubViewerPane — either add a 'Graph' tab rendering CommitGraphPanel inline, or a link/tab navigating to /{owner}/{repo}/graph."
artifacts: ["src/components/github-viewer/GitHubViewerPane.tsx", "src/app/(viewer)/[owner]/[repo]/layout.tsx", "src/app/(viewer)/[owner]/[repo]/graph/page.tsx"]
missing: ["Graph entry point in GitHubViewerPane (the primary repo viewer)"]

### 3. Lane C — Performance (~2–5k smooth + semantic zoom, ~10k+ usable, leak-free)
expected: C1 a ~2–5k-commit PUBLIC repo pans/zooms visibly smoothly with no long freezes; semantic zoom fades chips/avatars/badges when zoomed far out (dots+strokes remain). C2 a ~10k+-commit PUBLIC repo stays usable/interactive even if degraded — no hard hang, no crash. C3 (GRAPH-13) trigger Fast Refresh 20+ times (or route in/out / theme cycle) with graph open → WebGL contexts do NOT accumulate; no "too many active WebGL contexts"; memory not unbounded.
result: [pending]

### 4. Lane D — Cost cap (daily cap trips cleanly, AISpendIndicator)
expected: D1 set aiDailyCapCents=1, trigger manual re-classify → runClassifier returns {paused:true, reason:"daily-cap-reached"}, ZERO calls reach the Python agent, app shows clean cap-reached state (no crash). Restore cap after. D2 AISpendIndicator pill renders "AI: $X.XX/$Y.YY" and reddens near the cap.
result: [pending]

### 5. Lane E — Security posture (deep-link validation, IDOR ×2, XSS, exfil hygiene)
expected: E1 malformed ?c= (notahex / zzz / script-shaped) and a foreign-but-valid 40-char hex SHA → no drawer opens, no commit-detail fetch fires (Network tab). E2 request /{otherOwner}/{otherRepo}/graph for an unowned repo → not-found/redirect, never another user's commits. E3 request the sync-status endpoint for an unowned repo → 404/401, never another user's state or raw lastError. E4 a commit message with HTML (e.g. <img src=x onerror=alert(1)>) renders as literal escaped text in drawer + tooltip; no dangerouslySetInnerHTML sink. E5 committed UAT artifacts contain no private commit msgs/SHAs, no non-redacted private repo names, no tokens.
result: [pending]

## Summary

total: 5
passed: 0
issues: 2
pending: 3
skipped: 0
blocked: 0

## Gaps

- truth: "The GitGowen graph is reachable from the repo viewer the user actually uses (a Graph tab or link in the primary viewer navigates to the rendered graph)."
  status: resolved
  resolved_by: "24-08 — GitHubViewerPane now renders a Graph <Link> to /{owner}/{repo}/graph (after Commits). Confirmed in UAT: the Graph tab appears and navigates correctly."
  reason: "User reported: fail - I can't check the graph - there is no link / route. Fixed by gap plan 24-08."
  severity: major
  test: 2
  artifacts: ["src/components/github-viewer/GitHubViewerPane.tsx"]
  missing: []

- truth: "The graph renders a repo's synced commit history (dots/edges) — a repo with commits in the Commit table shows a non-empty graph."
  status: failed
  reason: "BLOCKER. loadGraphData reads prisma.commitLayout.findMany, but computeAndPersistLayout is never called from production code (only defined/exported/tested). DB proof: throwaway repo Commit=9, CommitLayout=0, 3 completed SyncJobs. The Phase 23 layout engine was never wired into the sync/render runtime, so the graph shows 'NO COMMITS YET / 0 commits' for every repo even when commits are synced."
  severity: blocker
  test: 1
  artifacts: ["src/lib/graph/layout/persist.ts", "src/lib/graph/sync/index.ts", "src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts"]
  missing: ["a runtime trigger calling computeAndPersistLayout after sync completes (and/or lazily on graph page load if layout is missing/stale)"]

- truth: "A user viewing the graph can reach the theme control (and core app chrome) so GRAPH-11 live re-tint is usable from the graph screen."
  status: failed
  reason: "The Graph tab (24-08, Approach A) navigates to the (viewer) route, whose layout lacks the dashboard sidebar. ThemeSwitcher lives only in sidebar.tsx:600 + settings, so theme control, AI spend, and dashboard nav vanish on the graph screen — blocks UAT A4/A5/A6 and defeats the premise of GRAPH-11 (recolor the live canvas)."
  severity: major
  test: 1
  artifacts: ["src/app/(viewer)/[owner]/[repo]/layout.tsx", "src/components/layout/theme-switcher.tsx", "src/components/graph/GraphToolbar.tsx"]
  missing: ["theme control (and/or key chrome) reachable from the graph view — e.g. a compact ThemeSwitcher in the graph toolbar or the (viewer) header"]
