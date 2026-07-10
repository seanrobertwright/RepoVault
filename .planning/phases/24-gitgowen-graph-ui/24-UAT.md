---
status: partial
phase: 24-gitgowen-graph-ui
source: [24-01-SUMMARY.md, 24-02-SUMMARY.md, 24-03-SUMMARY.md, 24-04-SUMMARY.md, 24-05-SUMMARY.md, 24-06-SUMMARY.md, 24-UAT-CHECKLIST.md]
started: 2026-07-10T13:56:31Z
updated: 2026-07-10T14:10:00Z
---

## Current Test

[paused — blocking navigation gap found (test 2). Fixing the Graph entry point in GitHubViewerPane before resuming. On resume: re-test Lane A (test 1), then Lanes B–E.]

## Tests

### 1. Lane A — Real-repo authentic history
expected: A1 WAL .db-shm during sync; A2 authentic render (dots/strokes/chips/avatars/badges); A3 type badges on every dot; A4 AI explanation in drawer + no re-run of classified commits; A5 six-theme in-place recolor with no flicker (fixed badge colors constant); A6 graphStalenessMs preset survives reload; A7 rate-limit shows themed retry-at + self-recovers (opportunistic).
result: [pending]
note: "Initial 'pass' retracted by user — could not actually reach the graph from the primary viewer (same navigation gap as Lane B, test 2). Re-test after the Graph-tab gap fix lands."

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
issues: 1
pending: 4
skipped: 0
blocked: 0

## Gaps

- truth: "The GitGowen graph is reachable from the repo viewer the user actually uses (a Graph tab or link in the primary viewer navigates to the rendered graph)."
  status: failed
  reason: "User reported: fail - I can't check the graph - there is no link / route. The Graph tab/route were wired into the route-based viewer (layout.tsx) but the primary repo viewer is the slide-in GitHubViewerPane pane (rendered from all dashboard surfaces), which has no Graph tab/reference. Route /{owner}/{repo}/graph works via direct URL but is undiscoverable."
  severity: major
  test: 2
  artifacts: ["src/components/github-viewer/GitHubViewerPane.tsx", "src/app/(viewer)/[owner]/[repo]/layout.tsx", "src/app/(viewer)/[owner]/[repo]/graph/page.tsx"]
  missing: ["Graph entry point (tab or link) in GitHubViewerPane.tsx"]
