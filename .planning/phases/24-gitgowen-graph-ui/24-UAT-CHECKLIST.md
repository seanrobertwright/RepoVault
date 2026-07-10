# Phase 24 (GitGowen Graph UI) — Real-Repo UAT Checklist

> **This is the `/gsd-verify-work`-drivable checklist for plan 24-07.** It closes out
> Phase 24 **and** the deferred Phase 16 & 17 `human_needed` UAT items, split by risk
> lane (D-18). A human drives the running app; Claude records each verdict. Each item
> is a single checkable PASS / FAIL / N-A with a notes box.

---

## ⚠️ D-18 Safety Rule (read before Lane B)

**Destructive scenarios (force-push, kill-mid-sync) run ONLY on a FRESHLY CREATED
throwaway repo — NEVER force-push a repo that matters.**

- Use `node scripts/uat/seed-throwaway-repo.mjs` to create the disposable repo. It is
  prefix-guarded (`repovault-uat-throwaway-…`); the `--rewrite` (force-push) mode
  **refuses** any target not matching that prefix.
- The seed script relies solely on ambient `gh` auth — it never reads or prints a
  GitHub token. Confirm `gh auth status` is green first.
- **Authentic-history / perf / theme / settings / classification** items (Lanes A, C,
  D, E) run against a REAL synced repo (perf uses PUBLIC repos, D-19).
- After the destructive lane, delete the throwaway repo:
  `node scripts/uat/seed-throwaway-repo.mjs --cleanup`.

---

## Per-Run Metadata (fill in before starting)

| Field | Value |
| --- | --- |
| UAT date | ________ |
| App commit SHA (`git rev-parse --short HEAD`) | ________ |
| Real repo (private → REDACT to `owner/•••`) | ________ |
| Throwaway repo name | ________ |
| ~2–5k-commit PUBLIC repo used (perf) | ________ |
| ~10k+-commit PUBLIC repo used (perf) | ________ |
| AI provider configured | ________ |
| App URL | http://localhost:6809 |

**Artifact-hygiene reminder (T-24-07-02):** before committing this filled-in checklist
or any Playwright HTML report / screenshots, confirm they contain **no** private-repo
commit messages/SHAs, **no** private repo names beyond owner-level redaction, and **no**
GitHub tokens/PATs.

---

## Pre-UAT Automated Gate (Task 1 — already run by the executor)

| # | Check | Command | Result |
| --- | --- | --- | --- |
| G1 | Full unit suite green | `npm test` | ☐ PASS ☐ FAIL |
| G2 | Graph Playwright specs green (nav, drawer, smoke) | `npx playwright test e2e/graph-nav.spec.ts e2e/graph-drawer.spec.ts e2e/graph-uat-smoke.spec.ts` | ☐ PASS ☐ FAIL |

> The executor records the actual gate result in 24-07's return message. If a dev server
> + authenticated session was not trivially available at execute time, the Playwright
> portion is deferred to be run at the start of this human UAT (see the executor note).

---

# Lane A — REAL-repo Authentic History (Task 2)

_Closes deferred Phase 16 items 1, 4, 5 and Phase 17 items 6, 7, 8. Real repo, already
connected + synced in RepoVault. Start `npm run dev` (:6809) and open
`/{owner}/{repo}/graph`._

### A1 — WAL active during sync (Phase 16 item 1)
- **Repo:** real
- **Steps:** Press Refresh; while the sync runs, inspect the filesystem next to the
  SQLite DB (`dev.db`).
- **Expected:** a `.db-shm` file is present during the active sync and disappears when
  idle (WAL active).
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### A2 — Authentic history renders (Phase 16/17 close-out)
- **Repo:** real
- **Steps:** Watch the `Building graph…` skeleton with a growing `{n} commits loaded`
  count, then the rendered canvas.
- **Expected:** lane dots, merge strokes, branch/tag chips, author avatars, and
  classification badges all render over real commit history.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### A3 — Classification badges present (Phase 17 item 6)
- **Repo:** real
- **Steps:** After sync, inspect the commit dots.
- **Expected:** every commit carries an inline type badge (feat/fix/docs/…) in its fixed
  semantic color; `CommitClassification` rows exist in the DB.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### A4 — AI explanations toggle (Phase 17 item 7)
- **Repo:** real (small — D-20)
- **Steps:** Settings > AI, toggle `enableAiExplanations` ON; trigger re-classify
  (`POST /api/classify/repo/{owner}/{name}`); open a commit drawer.
- **Expected:** the drawer's `AI explanation` section shows a one-line rationale;
  previously-classified commits were NOT re-run.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### A5 — Six-theme recolor (GRAPH-11)
- **Repo:** real
- **Steps:** Cycle through all 6 synthwave themes: tron, ares, clu, athena, aphrodite,
  poseidon.
- **Expected:** lane dots / strokes / branch chips recolor **in place** with NO full
  remount, NO flicker, NO blank flash; the fixed-color type badges (D-13) stay constant
  across themes.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### A6 — graphStalenessMs round-trip (SETTING-02, Phase 16 item 5)
- **Repo:** n/a (settings)
- **Steps:** Set `graphStalenessMs` to a non-default preset (e.g. 15m); full-reload the
  settings page and revisit.
- **Expected:** the chosen value persisted across the reload and return.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### A7 — Rate-limit / 401 handling (Phase 16 item 4, opportunistic)
- **Repo:** real (heavy sync)
- **Steps:** If a heavy sync hits a 429 (or a token expires mid-sync), observe the graph.
- **Expected:** the graph shows the themed rate-limit copy with a retry-at time and
  recovers automatically; a 401 triggers a silent refresh; NO raw internal error string
  is surfaced.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

---

# Lane B — THROWAWAY-repo DESTRUCTIVE (Task 3, D-18)

_Closes deferred Phase 16 items 2, 3. **Throwaway repo ONLY.** First run
`node scripts/uat/seed-throwaway-repo.mjs` to create + seed a disposable repo; connect
and sync it in RepoVault; open its graph._

### B1 — Force-push reconciliation, no rows deleted (Phase 16 item 2)
- **Repo:** throwaway
- **Steps:** Run `node scripts/uat/seed-throwaway-repo.mjs --rewrite <name>` (rewrites the
  tip + force-pushes on the throwaway repo only); trigger a Refresh sync.
- **Expected:** pre-force commits are NOT deleted (row count does not drop) and are now
  flagged `unreachable=true`.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### B2 — Show-rewritten-history toggle (D-08/D-09/D-10)
- **Repo:** throwaway
- **Steps:** Toggle **Show rewritten history** ON, then OFF; then leave the tab and
  return.
- **Expected:** ON renders the unreachable commits ghosted (reduced opacity α≈0.35 +
  dashed strokes) AND still clickable (drawer opens, `?c=` written); OFF hides them; the
  toggle **resets to OFF** on revisit (ephemeral, D-08).
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### B3 — Kill mid-sync recovery + WAL integrity (Phase 16 item 3)
- **Repo:** throwaway
- **Steps:** Start a sync; while it runs, hard-kill the Next.js dev process (`kill -9` /
  end the dev-server task). Restart the app.
- **Expected:** the orphaned `running` SyncJob was swept to `failed` with
  `lastError="server restart"`; the graph loads without corruption; a fresh sync
  completes cleanly (WAL integrity preserved — no partial/corrupt DB).
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### B4 — Throwaway-only confirmation + cleanup
- **Steps:** Confirm every destructive action targeted only the prefix-guarded throwaway
  repo; then run `node scripts/uat/seed-throwaway-repo.mjs --cleanup <name>`.
- **Expected:** no real repo was touched; the throwaway repo is deleted.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

---

# Lane C — PERFORMANCE (Task 4, GRAPH-14 / D-19)

_Claude selects at UAT time one ~2–5k-commit PUBLIC repo and one ~10k+-commit PUBLIC repo,
connects + syncs each, opens each graph._

### C1 — ~2–5k repo pans/zooms smoothly + semantic zoom (GRAPH-14, D-17)
- **Repo:** ~2–5k public
- **Steps:** Pan and zoom continuously; zoom far out.
- **Expected:** motion stays visibly smooth with no long freezes; semantic zoom kicks in
  (chips/avatars/badges fade out when zoomed far out; dots + strokes remain) so the shape
  of history stays legible.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### C2 — ~10k+ repo usable if degraded (GRAPH-14)
- **Repo:** ~10k+ public
- **Steps:** Open the graph; interact.
- **Expected:** the graph remains usable/interactive even if visibly degraded — no hard
  hang, no crash.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### C3 — Leak-free across Fast Refresh (GRAPH-13)
- **Repo:** either
- **Steps:** With the graph open, edit a graph source file to trigger Next.js Fast
  Refresh 20+ times (or toggle themes / route in-and-out repeatedly); watch WebGL context
  count in devtools.
- **Expected:** WebGL contexts do NOT accumulate (count returns to baseline; no "too many
  active WebGL contexts" warning); memory does not grow unbounded.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

---

# Lane D — COST-CAP (Task 5, D-20)

_Closes deferred Phase 17 item 9. On the configured AI provider, a small repo with
multiple unclassified commits._

### D1 — Daily cap trips cleanly, no agent calls (Phase 17 item 9)
- **Repo:** small
- **Steps:** In Settings set `aiDailyCapCents` to 1 (trivial spend); trigger a manual
  re-classify (`POST /api/classify/repo/{owner}/{name}`). Restore the cap afterward.
- **Expected:** `runClassifier` returns `{ paused: true, reason: "daily-cap-reached" }`;
  ZERO calls reach the Python agent (check logs / agent activity); the app shows a clean
  cap-reached state (no crash, no unhandled error).
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### D2 — AISpendIndicator (Phase 17 item 8)
- **Repo:** any
- **Steps:** Log in, navigate the dashboard; observe the AISpendIndicator pill.
- **Expected:** the pill renders `AI: $X.XX/$Y.YY` and turns red as it approaches the cap.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

---

# Lane E — SECURITY POSTURE (Task 6)

_Prove the mitigations the implementation plans (24-01/24-05/24-06) merely claimed —
validate, do not assume. The Task 1 smoke spec (`e2e/graph-uat-smoke.spec.ts`) already
mechanizes E1's malformed/foreign `?c=` path._

### E1 — Deep-link input validation (24-06)
- **Steps:** In a real browser, load the graph with a malformed `?c=` (`?c=notahex`,
  `?c=zzz`, and a script-shaped value), and a foreign-but-valid 40-char hex SHA not in
  this repo. Watch the Network tab.
- **Expected:** none opens the commit drawer and none issues a commit-detail fetch — the
  raw param resolves to null and is never fetched, never routed (T-24-06-01/03).
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### E2 — IDOR: unowned graph route (24-01)
- **Steps:** Signed in as the test user, request `/{otherOwner}/{otherRepo}/graph` for a
  repo the session user does not own.
- **Expected:** not-found / redirect — never another user's commits.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### E3 — IDOR: unowned sync-status endpoint (24-05)
- **Steps:** Request the sync-status endpoint for a repo the session user does not own.
- **Expected:** 404 / 401 — never another user's sync state or a raw `lastError`.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### E4 — XSS / raw-HTML sink (24-06)
- **Steps:** On the throwaway repo, seed a commit whose message contains HTML-looking text
  (e.g. `<img src=x onerror=alert(1)>`); open it in the drawer and hover its tooltip. Also
  grep the graph components for a raw-HTML sink.
- **Expected:** the HTML-looking text renders as literal escaped text (no execution) in
  both the drawer and tooltip; there is NO `dangerouslySetInnerHTML` (or equivalent
  raw-HTML sink) in the graph drawer/tooltip production code.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

### E5 — Data-exfil hygiene (this plan's own surface)
- **Steps:** Review the committed UAT artifacts (this checklist, Playwright HTML report,
  screenshots) and the throwaway repo seed.
- **Expected:** no private-repo commit messages/SHAs, no real names for private repos
  beyond owner-level redaction, no GitHub tokens/PATs in any artifact; the throwaway repo
  was seeded with no real secrets.
- **Result:** ☐ PASS ☐ FAIL ☐ N-A — notes: ________

---

## Deferred Phase 16 / 17 item traceability

| Source item | Lane item | Verdict |
| --- | --- | --- |
| P16 #1 WAL `.db-shm` | A1 | ☐ |
| P16 #2 Force-push reconciliation | B1 | ☐ |
| P16 #3 Kill mid-sync recovery | B3 | ☐ |
| P16 #4 Rate-limit / 401 refresh | A7 | ☐ |
| P16 #5 Settings round-trip | A6 | ☐ |
| P17 #6 Classification badges | A3 | ☐ |
| P17 #7 Explanations toggle | A4 | ☐ |
| P17 #8 AISpendIndicator | D2 | ☐ |
| P17 #9 Daily cap trips | D1 | ☐ |

---

## Final Verdict

- [ ] Lane A (real-repo authentic history) — all PASS
- [ ] Lane B (throwaway destructive) — all PASS
- [ ] Lane C (performance) — all PASS
- [ ] Lane D (cost-cap) — all PASS
- [ ] Lane E (security posture) — all PASS

**Overall:** ☐ PASS ☐ FAIL — sign-off: ________ (date: ________)

> When all five lanes are approved, the executor (or a continuation agent) writes
> `24-07-SUMMARY.md` with the per-scenario verdict and marks Phase 24 complete.
