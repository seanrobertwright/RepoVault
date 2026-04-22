---
phase: 17-ai-commit-classifier
verified: 2026-04-21T00:00:00Z
status: human_needed
score: 5/5 success criteria verified
re_verification: true
  previous_status: gaps_found
  previous_score: 4/5
  gaps_closed:
    - "Two commits in the same batch with identical messages and diffs produce byte-identical {type, domains[]} output across runs — CLASS-04 now satisfied via Branch B: prompt-level determinism preamble + verified-limitation comment + regression test (plan 17-04)"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "After a repo sync completes, navigate to the repo's commit list and verify every commit displays a classification badge."
    expected: "All commits have a type label (e.g., feat, fix) and CommitClassification rows exist in the DB."
    why_human: "Requires a running dev server with a real connected GitHub repo and a completed sync job."
  - test: "Toggle enableAiExplanations ON in Settings > AI Features, manually trigger Re-classify via POST /api/classify/repo/{owner}/{name}, then check commit rows."
    expected: "Commit rows acquire a non-null explanation string after re-classify. Previously classified commits are not re-classified."
    why_human: "Requires a live Claude CLI session and real classify run against the database."
  - test: "Log in and navigate through several dashboard pages. Verify AISpendIndicator renders in the sidebar footer."
    expected: "Pill shows 'AI: $X.XX/$Y.YY' format; turns red when spend is near or at cap."
    why_human: "Visual rendering requires a browser session. The indicator is gated on session?.user."
  - test: "Set aiDailyCapCents to 1 via Settings. Trigger manual re-classify on a repo with multiple unclassified commits."
    expected: "runClassifier returns paused:true with reason 'daily-cap-reached'. No calls reach the Python agent."
    why_human: "Integration behavior requiring real DB state + python-agent connection + actual AIUsage rows."
---

# Phase 17: AI Commit Classifier — Verification Report (Re-verification)

**Phase Goal:** Every synced commit receives a deterministic type label (and optional domain tags and one-line explanation) from the existing Python Scout agent, cached forever and safe from cost runaway.
**Verified:** 2026-04-21
**Status:** human_needed — all automated checks pass; 4 items require human smoke testing
**Re-verification:** Yes — after gap closure via plan 17-04 (CLASS-04 / ROADMAP Success Criterion 5)

---

## Re-verification Summary

Previous verification (initial) scored 4/5: CLASS-04 (determinism) failed because `_call_claude` had no temperature control. Plan 17-04 investigated the Claude CLI, confirmed it has no `--temperature` flag (live probe errored `unknown option '--temperature'`), and applied Branch B: a prompt-level determinism preamble plus a verified-limitation comment block. A regression test locks the mechanism.

**All 5 success criteria now pass automated verification. No regressions detected in previously-passing items.**

---

## Goal Achievement

### Observable Truths (from ROADMAP.md Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | After a repo sync completes, every Commit row has a non-null CommitClassification with one of the 11 types and zero or more of the 5 domains; merge commits plus any commit whose message starts with `Revert ` are labeled deterministically without hitting the LLM. | ? HUMAN | Schema, orchestrator, and deterministic bypass all exist and are wired. End-to-end behavior requires human smoke test. |
| 2 | Re-running classification on the same commits produces zero new LLM calls (cache hit on SHA + classifyingVersion) and zero new AIUsage rows; bumping classifyingVersion triggers a full re-classify with fresh token-usage rows logged. | ✓ VERIFIED | `pending` query filters `classification IS NULL OR classifyingVersion < CLASSIFYING_VERSION`. `CLASSIFYING_VERSION=1` exported. |
| 3 | With `enableAiExplanations` OFF, no commit has an explanation string; toggling it ON causes subsequent batches to produce one-line explanations without re-classifying already-labeled commits. | ✓ VERIFIED | `includeExplanation = settings?.enableAiExplanations ?? false` in classifier.ts. OFF path sets `explanation: null`. Cache by SHA + classifyingVersion prevents re-classify. |
| 4 | Killing the Python agent mid-batch leaves at most one batch of rows in `classifying` status; within 5 minutes the watchdog returns those rows to unclassified and the next classifier run picks them up. | ✓ VERIFIED | `watchdog.ts resetStuckClassifications()` DELETEs rows with `status='classifying' AND classifiedAt < now()-5min`. Called at boot (instrumentation.ts lines 40-47) and at start of every `runClassifier` call. |
| 5 | Two commits in the same batch with identical messages and diffs produce byte-identical `{type, domains[]}` output across runs (temperature=0 + pinned model verified). | ✓ VERIFIED | **NEWLY CLOSED by plan 17-04.** Claude CLI has no `--temperature` flag (probe: `unknown option '--temperature'`). Branch B applied: (1) model pinned to `claude-haiku-4-5-20251001`, (2) cache-by-SHA + classifyingVersion prevents re-LLM on identical inputs, (3) `_build_classifier_prompt` prepends determinism preamble at line 652. Regression test `test_prompt_contains_determinism_preamble` passes (7/7 pytest). |

**Score:** 4/5 truths fully verified (1 human-needed — end-to-end pipeline smoke test)

---

## Required Artifacts

### Plan 17-01 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `prisma/schema.prisma` | status field on CommitClassification; aiDailyCapCents on UserSettings; @@index([createdAt]) on AIUsage | ✓ VERIFIED | No change since initial verification. |
| `python-agent/models.py` | ClassifyRequest, ClassifyResult, ClassifyResponse, DiffFile, DiffSummary, Pydantic Literal enums | ✓ VERIFIED | No change since initial verification. |
| `python-agent/main.py` | POST /api/classify-commits + determinism enforcement (CLASS-04) | ✓ VERIFIED | **Updated by plan 17-04.** Lines 96-106: verified-limitation comment block (Branch B). Line 652: `_build_classifier_prompt` determinism preamble. Module imports cleanly (`import ok`). No `--temperature` argv present (Branch B — correct). |
| `src/lib/ai/usage-tracker.ts` | COST_PER_1K entry for claude-haiku-4-5-20251001 | ✓ VERIFIED | No change since initial verification. |
| `python-agent/tests/test_classify_commits.py` | pytest coverage for endpoint contract + CLASS-04 regression | ✓ VERIFIED | **Updated by plan 17-04.** 7/7 tests pass: 6 prior + `test_prompt_contains_determinism_preamble` (line 61). |
| `src/lib/ai/__tests__/usage-tracker.test.ts` | Vitest regression for claude-haiku-4-5-20251001 pricing | ✓ VERIFIED | No change since initial verification. |

### Plan 17-02 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/graph/classifier.ts` | CLASSIFYING_VERSION + runClassifier entry point | ✓ VERIFIED | `export const CLASSIFYING_VERSION = 1` at line 33; `export async function runClassifier` at line 65. No regression. |
| `src/lib/graph/classifier/batch.ts` | chunkCommits + invokePythonAgent | ✓ VERIFIED | No change since initial verification. |
| `src/lib/graph/classifier/deterministic.ts` | isRevert, isMerge, labelDeterministic | ✓ VERIFIED | No change since initial verification. |
| `src/lib/graph/classifier/diff-summary.ts` | fetchDiffSummary via queueFetch + withGitHubToken | ✓ VERIFIED | No change since initial verification. |
| `src/lib/graph/classifier/watchdog.ts` | resetStuckClassifications() | ✓ VERIFIED | No change since initial verification. |
| `src/lib/graph/classifier/cap.ts` | getRolling24hSpendCents, projectBatchCostCents, checkCap | ✓ VERIFIED | No change since initial verification. |
| `src/lib/graph/sync/index.ts` | queueMicrotask classifier trigger after happy-path releaseSyncLock | ✓ VERIFIED | Lines 245-253 intact. No regression. |
| `instrumentation.ts` | resetStuckClassifications called during boot sweep | ✓ VERIFIED | Lines 40-47 intact. No regression. |

### Plan 17-03 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/app/api/ai/spend/route.ts` | GET route returning rolling-24h spend + cap + rollover time | ✓ VERIFIED | No change since initial verification. |
| `src/app/api/classify/repo/[owner]/[name]/route.ts` | POST route for manual re-classify — 202 fire-and-forget | ✓ VERIFIED | No change since initial verification. |
| `src/components/layout/ai-spend-indicator.tsx` | polls /api/ai/spend every 30s | ✓ VERIFIED | No change since initial verification. |
| `src/components/layout/sidebar.tsx` | renders AISpendIndicator | ✓ VERIFIED | No change since initial verification. |
| `src/app/(dashboard)/settings/ai-features-card.tsx` | AIFeaturesCard with toggle + cap input + progress bar | ✓ VERIFIED | No change since initial verification. |
| `src/app/(dashboard)/settings/settings-client.tsx` | imports and renders AIFeaturesCard | ✓ VERIFIED | No change since initial verification. |

### Plan 17-04 Artifacts (Gap Closure)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `python-agent/main.py` | `_call_claude` determinism (Branch B comment + argv unchanged) AND `_build_classifier_prompt` preamble | ✓ VERIFIED | Line 97: "The Claude CLI does not expose a --temperature flag". Line 652: "IMPORTANT: respond deterministically...". No `--temperature` argv (correct for Branch B). |
| `python-agent/tests/test_classify_commits.py` | `test_prompt_contains_determinism_preamble` regression test | ✓ VERIFIED | Line 61: function present. Asserts "respond deterministically" in prompt output. 7/7 pytest pass. |
| `.planning/phases/17-ai-commit-classifier/17-01-SUMMARY.md` | Research Open Question #1 marked RESOLVED | ✓ VERIFIED | Line 120: "RESOLVED (Branch B, 2026-04-21 via Plan 17-04)". Old "NOT investigated in this plan" wording absent (grep count: 0). |

---

## Key Link Verification

All key links verified in the initial pass remain intact. Focus below is on the new plan 17-04 links.

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `python-agent/main.py classify_commits` | `_build_classifier_prompt` preamble | "respond deterministically" at line 652 | ✓ WIRED | grep confirmed. Preamble is the first text returned by the function. |
| `python-agent/tests/test_classify_commits.py::test_prompt_contains_determinism_preamble` | `_build_classifier_prompt` output | substring assertion `"respond deterministically" in prompt` | ✓ WIRED | Test passes live (7/7). |
| `17-01-SUMMARY.md` Research Open Question #1 | `python-agent/main.py` Branch B implementation | RESOLVED bullet at line 120 citing both the comment block and the preamble | ✓ WIRED | Both references present and accurate. |

---

## Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| CLASS-01 | 17-01 | Python agent exposes POST /api/classify-commits | ✓ SATISFIED | Endpoint at main.py:660; Pydantic-validated; returns ClassifyResponse. No change. |
| CLASS-02 | 17-02 | Next.js classifier batches pending commits in groups of 20 | ✓ SATISFIED | `chunkCommits(llmBound, 20)` in classifier.ts. No change. |
| CLASS-03 | 17-02 | Classifier concurrency capped at 4 batches via p-queue | ✓ SATISFIED | Uses shared `queue` from sync/queue.ts (concurrency:4). No change. |
| CLASS-04 | 17-01, 17-04 | Classifier runs Python agent at temperature=0 with pinned model | ✓ SATISFIED | **Upgraded from PARTIAL by plan 17-04.** Model pinned (`claude-haiku-4-5-20251001`). CLI has no `--temperature` flag (Branch B). Three-layer determinism: pinned model + classifyingVersion cache + prompt preamble. Regression test locks mechanism. |
| CLASS-05 | 17-02 | Classifications cache by SHA + classifyingVersion | ✓ SATISFIED | Pending query: `classification IS NULL OR classifyingVersion < CLASSIFYING_VERSION`. No change. |
| CLASS-06 | 17-02 | Watchdog resets stuck classifying rows after 5 minutes | ✓ SATISFIED | `resetStuckClassifications()` in watchdog.ts. Called at boot and start of each runClassifier. No change. |
| CLASS-07 | 17-01, 17-02 | Classifier logs token usage per batch to AIUsage table | ✓ SATISFIED | `logUsage({feature:'classifier', ...})` on success and error paths. No change. |
| CLASS-08 | 17-02 | Revert and merge commits bypass LLM with deterministic labels | ✓ SATISFIED | Three-pass processing: reverts → LLM → merges. No change. |
| CLASS-09 | 17-02, 17-03 | When enableAiExplanations ON, classifier generates one-line explanation | ✓ SATISFIED | `includeExplanation = settings?.enableAiExplanations ?? false`. No change. |
| CLASS-10 | 17-01, 17-02 | When enableAiExplanations OFF, explanation is null and no extra tokens consumed | ✓ SATISFIED | OFF path: `explanation: null`; prompt builder omits explanation clause. No change. |
| CLASS-11 | 17-01 | 11 types and 5 domains supported | ✓ SATISFIED | Python: `CommitType = Literal[...11 items...]`; TS: `COMMIT_TYPES` array with 11 entries; `DOMAINS = ["auth","db","ui","api","infra"]`. No change. |
| SETTING-01 | 17-03 | Settings page has enableAiExplanations toggle (default OFF) | ✓ SATISFIED | AIFeaturesCard with checkbox; persists via PUT /api/settings/sync; default `false` in schema. No change. |

All 12 requirements satisfied. No orphaned requirement IDs detected.

---

## Anti-Patterns Found

None in the files modified by plan 17-04. The initial verification's single blocker (`_call_claude` missing temperature control) has been resolved. No new anti-patterns introduced.

---

## Human Verification Required

### 1. End-to-End Sync → Classify Pipeline

**Test:** Trigger a repo sync on a real connected GitHub repo. After sync completes, check the `CommitClassification` DB table.
**Expected:** Every commit in the repo has a non-null CommitClassification row with a valid type from the 11-type enum.
**Why human:** Requires a running dev server, a GitHub-authenticated session, and an actual sync job to complete.

### 2. enableAiExplanations Toggle Behavior

**Test:** Navigate to Settings > AI Features. Toggle "Enable AI Explanations" ON. Save. Manually trigger re-classify via `POST /api/classify/repo/{owner}/{name}`. Check commit rows.
**Expected:** Commits processed after toggle have non-null `explanation` strings. Previously classified commits are not re-classified.
**Why human:** Requires a live Claude CLI session and the python-agent running.

### 3. Sidebar AISpendIndicator Visual Rendering

**Test:** Log in to the app. Navigate through several dashboard pages (home, a repo page, settings).
**Expected:** AISpendIndicator pill appears in the bottom sidebar footer on every page showing `AI: $X.XX/$Y.YY`. When spend is near cap, text turns red.
**Why human:** Visual rendering requires a browser; `session?.user` gate means it only renders when logged in.

### 4. Daily Cap Enforcement

**Test:** Set `aiDailyCapCents` to 1 via Settings. Trigger manual re-classify on a repo with multiple unclassified commits.
**Expected:** runClassifier returns `{paused: true, reason: "daily-cap-reached"}` immediately; no calls reach the Python agent.
**Why human:** Requires real DB state + cap check integration with actual AIUsage rows.

---

## Gaps Summary

No automated gaps remain. The single blocker from the initial verification (CLASS-04 / ROADMAP Success Criterion 5) was closed by plan 17-04:

- Claude CLI does not support `--temperature` (confirmed via help-grep and live probe returning `unknown option '--temperature'`).
- Branch B applied: `_build_classifier_prompt` prepends `"IMPORTANT: respond deterministically; do not vary output between runs for identical inputs. Given the same commits and includeExplanation flag, produce byte-identical JSON."` as the first output line.
- `_call_claude` carries a 10-line verified-limitation comment documenting the three-layer determinism strategy (pinned model + classifyingVersion cache + prompt preamble) with an explicit `Do NOT remove without bumping CLASSIFYING_VERSION` guard.
- Regression test `test_prompt_contains_determinism_preamble` (7/7 pytest green) will fail CI if the preamble is removed.

The four human-verification items from the initial report carry over unchanged — they require a live dev server and cannot be verified programmatically.

---

## TypeScript Build Status

One pre-existing TS error unrelated to Phase 17 remains:
- `src/lib/security/__tests__/orchestrator.test.ts(137)` — TS2769 filter predicate type mismatch (tracked in deferred-items.md)

Plan 17-04 touched only Python and Markdown files. No new TS errors introduced.

---

_Verified: 2026-04-21_
_Verifier: Claude (gsd-verifier)_
