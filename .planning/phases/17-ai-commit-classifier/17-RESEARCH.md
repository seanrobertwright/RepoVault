# Phase 17: AI Commit Classifier - Research

**Researched:** 2026-04-21
**Domain:** LLM-backed batch classification over SQLite-persisted GitHub commits, Python FastAPI agent + Next.js orchestrator, cost-controlled
**Confidence:** HIGH

## Summary

Phase 17 composes entirely out of established in-repo patterns: the Phase 16 sync stack (shared `p-queue(4)`, `withGitHubToken`, rate-limit helpers), the Python agent's `/api/recommendations` Langfuse + Pydantic + `_call_claude` template, and the `AIUsage` logging surface. The only net-new infrastructure is (a) a `status` column on `CommitClassification` (migration), (b) an `aiDailyCapCents` field on `UserSettings` (migration), and (c) a `POST /api/classify-commits` endpoint in `python-agent/main.py`. The Next.js orchestrator (`src/lib/graph/classifier.ts`) plus a watchdog, an auto-trigger hook in `runSync`, a "Re-classify" button, a settings section, and a side-nav spend indicator complete the feature.

User decisions have locked nearly every significant choice (pinned model, batch size, concurrency, diff shape, cap policy, UI placement). Research effort therefore focused on verifying schema gaps, pricing calibration, and the exact plumbing points in Phase 16 code.

**Primary recommendation:** Structure Phase 17 as 3 plans — (1) Schema migration + Python `/api/classify-commits` endpoint + Pydantic/Langfuse scaffold, (2) Next.js `classifier.ts` orchestrator (batching, queue reuse, cap enforcement, watchdog, AIUsage logging, deterministic bypass, auto-trigger hook), (3) Settings "AI Features" section + side-nav spend indicator + "Re-classify" button. Cross-plan contracts: the `status` column must land in plan 1 before plan 2 can write rows. Plans 2 and 3 can parallelize once plan 1 ships.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Phase Boundary**
- Every synced commit receives a deterministic type label (1 of 11) and zero-or-more domain tags (from 5) — optionally plus a one-line explanation — from the existing Python Scout agent. Results are cached forever on `sha + classifyingVersion`, bypass the LLM for merges and reverts, and are protected from cost runaway by batch/concurrency caps **and** a user-configurable hard daily spend cap.
- **In scope:** classifier endpoint in `python-agent/main.py`, Next.js orchestrator `src/lib/graph/classifier.ts`, watchdog, `enableAiExplanations` Settings toggle with new "AI Features" section, hard-cap enforcement, always-visible spend indicator.
- **Out of scope:** per-repo settings, diff persistence in the Commit table (that is a Phase 16 schema concern), AI-badge rendering in the graph canvas (Phase 19).

**Diff representation sent to the LLM**
- Input shape per commit: message + full list of changed file paths + per-file `additions` / `deletions` / `status`. **No diff body.**
- Large-diff truncation: when a commit has >500 files or >10k total lines changed, sort by `additions+deletions` DESC, keep top 50, append a `truncatedFiles: {count, linesOmitted}` marker. LLM still runs.
- Merge commits: ALL merges (including octopus, `parents.length >= 2`) bypass the LLM per CLASS-08. Deterministic labeling:
  - If first-parent has a `CommitClassification` row → inherit its `type`, `domains=[]`.
  - Else → `type='chore'`, `domains=[]`.
- Revert commits: message prefix `Revert ` (exact, case-sensitive) → `type='revert'`, `domains=[]`, no LLM call.

**Diff source & ownership**
- Next.js fetches diff summaries at classify-time via `GET /repos/{owner}/{name}/commits/{sha}`, extracting `files[].filename`, `additions`, `deletions`, `status`.
- Reuses `cachedGitHubFetch` + the shared `p-queue` (concurrency 4) from Phase 16-03.
- Python agent **never** touches the GitHub API. Tokens stay on the Next.js side per Phase 16's boundary.
- **Do NOT add a `diffSummary` column to the Commit table.** If diff-persistence becomes necessary, it belongs to a future Phase 16.x, not Phase 17.

**Model & prompt shape**
- Pinned model: `claude-haiku-4-5-20251001`. Same model currently used by `/api/recommendations`. Label constant in Python so a single edit re-pins.
- Temperature: `0`. Locked by CLASS-04.
- Batch strategy: one prompt per 20-commit batch, one JSON response covering all 20. Matches CLASS-02. Pydantic validates the full array.
- Parallelism: 4 concurrent batches via `p-queue` on the Next.js side (CLASS-03).
- Few-shot: include 3–5 curated examples in the system prompt covering edge cases (feat vs fix ambiguity; docs-only under src/; test when only `*.test.*` / `__tests__/` files; security signal; merge/revert NOT included — they bypass LLM).
- Output constraints: strict Pydantic with `Literal` enums for type and each domain. On validation failure: 1 retry, then batch is abandoned (see failure handling).
- Langfuse trace per batch — mirrors `/api/recommendations` pattern (root span + generation span per attempt).

**Failure & fallback**
- Bad JSON after 1 retry: leave all 20 rows unclassified (`CommitClassification IS NULL`). Log an `AIUsage` row with an error flag so failed spend is accounted for. Next classifier run retries these commits.
- Partial batch success (valid JSON, some invalid type/domain enum values): write the valid commits to `CommitClassification`, leave the invalid ones `NULL`. Per-item Pydantic validation, not all-or-nothing.
- Per-commit state machine (three states): no row → unclassified (neutral fallback badge); row with `status='classifying'` → in-flight; row with valid `type` → classified. `status` field lives on the classification row; watchdog resets `classifying` rows older than 5 minutes (CLASS-06).
- Python agent unreachable (5xx, timeout, connection refused): exponential backoff in `classifier.ts` (match Phase 16-03 rate-limit helper). After N consecutive failures the run stops cleanly; the latest `SyncJob.lastError` (or a dedicated classifier error surface — planner to decide) records the reason. Rows stay `NULL` for next run.

**Trigger & cost controls**
- Triggers: Auto (fires when `SyncJob` transitions to `completed` — plug into Phase 16 orchestrator completion hook); Manual ("Re-classify commits" button on repo page).
- `classifyingVersion` bump: hardcoded constant in `src/lib/graph/classifier.ts` (e.g., `export const CLASSIFYING_VERSION = 1`). Bumping = code change + commit. Triggers full re-classify on next run. No UI surface.
- Hard daily cap (NEW UserSettings field): `aiDailyCapCents: Int @default(500)` — default **$5.00/day**, stored in cents.
- Enforcement window: rolling 24h, `SELECT SUM(costEstimate) FROM AIUsage WHERE createdAt > datetime('now', '-24 hours')`.
- Pre-flight check before dequeuing each batch: if `spend + projected_batch_cost >= cap`, stop dequeuing.
- Cap hit behavior: current in-flight batch completes, then classifier pauses. UI banner: `"Daily AI cap reached — resumes at {rollover_time}"`. User can raise cap in Settings to resume immediately.
- Projected batch cost uses a conservative constant (planner to calibrate against Haiku 4.5 pricing — see Pricing Calibration below).

**Settings UI**
- New section titled "AI Features".
- First controls: `enableAiExplanations` toggle (default OFF; caption: "Generate a one-line AI explanation per commit. Increases token usage roughly 3x."); `aiDailyCapCents` numeric input rendered as dollars (caption: "Classifier pauses when 24h spend hits this amount.").
- Live spend indicator inside the section: `"$X.XX of $Y.YY used (last 24h)"` with progress bar.
- **Always-visible spend indicator in the side nav** — same rolling-24h number, compact form (e.g., `AI: $0.43/$5.00`). Visible on every page. **Preferred location: side nav (always visible), not footer.**

### Claude's Discretion

- Exact prompt wording for the system message (few-shot examples, rule list structure).
- Precise error-surface shape when the Python agent is down (new field vs reusing `SyncJob.lastError` — planner to decide).
- Whether the side-nav spend indicator is a shared component with the Settings progress bar or bespoke.
- Whether `classifyingVersion` should also be exposed as a debug-mode indicator somewhere.
- Exact exponential-backoff parameters for Python agent retries (reuse Phase 16-03 defaults is fine).

### Deferred Ideas (OUT OF SCOPE)

- Per-repo classifier settings — UserSettings only (SETTING-01).
- Two-stage pipeline (Haiku labels + Sonnet explanations) — revisit after Phase 19 surfaces quality feedback.
- Diff-body-to-LLM option — only if paths+stats proves too coarse.
- Persist `diffSummary` on the Commit row — Phase 16.x concern only if classify-time fetch proves too slow.
- Monthly cost view / historical charts — Phase 15 surfaces can be layered on later.
- Tool-use / structured-output API instead of CLI + Pydantic retry — rework only if parse failures become real.
- Circuit breaker with cooldown for Python agent downtime — exponential backoff is sufficient.
- `classifyingVersion` as user-visible setting — keep dev-controlled unless a use case emerges.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CLASS-01 | Python agent exposes `POST /api/classify-commits` accepting `{commits:[{sha,message,diffSummary}], includeExplanation: boolean}` returning `{results:[{sha,type,domains[],explanation?}]}` | Template from `python-agent/main.py` §`/api/recommendations` (lines 515-612) — copy Langfuse root+generation span shape, Pydantic `model_validate_json` + `_extract_json`, retry-on-parse-error pattern, `_call_claude(prompt, model)` helper (line 88-106). New `ClassifyRequest`/`ClassifyResult`/`ClassifyResponse` Pydantic models in `python-agent/models.py` with `Literal` unions for 11 types + 5 domains. |
| CLASS-02 | Next.js `classifier.ts` batches pending (`CommitClassification IS NULL` OR `status` != final) commits in groups of 20 per LLM call | `for (let i=0; i<pending.length; i+=20)` chunking in orchestrator; one HTTP POST to python agent per batch. Schema has `CommitClassification.commitSha` as `@id` — filter via `prisma.commit.findMany({ where: { repoId, classification: { is: null } } })` or LEFT JOIN equivalent. |
| CLASS-03 | Classifier concurrency capped at 4 batches via `p-queue` | Reuse the existing shared singleton `queue` from `src/lib/graph/sync/queue.ts` — **do NOT create a second p-queue**. The same queue currently caps REST + GraphQL to 4; classifier batches ride on it so total external I/O stays bounded. Grep invariant from Plan 16-03 SUMMARY: `grep "concurrency: 4" src/lib/graph/` must remain exactly 1 match. Consider a separate queue ONLY if planner confirms GitHub diff-summary fetches must be throttled independently of python-agent POSTs (recommendation: single shared queue — simpler, respects GitHub budget, python agent is local so no external rate concern). |
| CLASS-04 | `temperature=0` + pinned model for deterministic labels | `_call_claude` in python-agent passes `--model claude-haiku-4-5-20251001`. Temperature control via Claude CLI: it runs non-interactive with `-p --print`; temperature is set via env or CLI flag (`--temperature 0`). **Open question:** verify current Claude CLI supports `--temperature`; if not, use Claude API directly or document that the CLI default is effectively deterministic for structured-JSON prompts. |
| CLASS-05 | Cache by SHA + `classifyingVersion` — unchanged commits are never re-classified | `CommitClassification.classifyingVersion Int @default(1)` already exists (schema line 473). Orchestrator's pending query: `where: { OR: [{ classification: { is: null } }, { classification: { classifyingVersion: { lt: CLASSIFYING_VERSION } } }] }`. Bump constant in `src/lib/graph/classifier.ts` to trigger full re-classify. |
| CLASS-06 | Watchdog resets rows stuck in `classifying` status for >5 min | **SCHEMA GAP:** current `CommitClassification` model has no `status` field. Migration required. Add `status String @default("classifying")` + `classifiedAt DateTime @default(now()) @updatedAt`-style timestamp (or reuse `classifiedAt` as the "last state transition" marker). Watchdog: `UPDATE CommitClassification SET status='unclassified' WHERE status='classifying' AND classifiedAt < now() - 5min` — or simpler: DELETE the row so the pending query picks it up again. Implementation choice: delete is simpler and matches "no row → unclassified" state-machine rule. |
| CLASS-07 | Classifier logs token usage per batch to the existing `AIUsage` table | Reuse `logUsage({feature:'classifier', provider:'anthropic', model:'claude-haiku-4-5-20251001', inputTokens, outputTokens})` from `src/lib/ai/usage-tracker.ts`. **Pricing gap:** `COST_PER_1K` dict (usage-tracker.ts lines 3-9) does NOT include `claude-haiku-4-5-20251001` — will fall through to `default` ($0.001 in / $0.002 out per 1K). Must add `"claude-haiku-4-5-20251001": { input: 0.001, output: 0.005 }` (per Anthropic pricing: $1/M input, $5/M output — see Pricing Calibration). |
| CLASS-08 | Revert prefix + merge commits bypass LLM | Revert: `if (commit.message.startsWith('Revert ')) { write({type:'revert', domains:[]}) }`. Merge: check `prisma.commitParent.count({where:{childSha:commit.sha}}) >= 2`. For merges, lookup first-parent (`parentIndex=0`) classification; inherit type if present, else `type='chore', domains=[]`. Write directly to `CommitClassification` with `status='classified'` and the pinned `modelUsed='deterministic-merge'` or `'deterministic-revert'` (distinguishes from LLM output in AIUsage queries). |
| CLASS-09 | When `enableAiExplanations` ON, generate one-line explanation per commit | Read `UserSettings.enableAiExplanations`, pass as `includeExplanation: true` in `ClassifyRequest`. Prompt template conditionally includes the "and write a one-line explanation" instruction + `explanation` field in the response schema. |
| CLASS-10 | When OFF, `explanation=null` and no explanation-cost tokens | Same `ClassifyRequest.includeExplanation=false` path. Pydantic `explanation: Optional[str] = None`. Prompt omits explanation instruction entirely (saves ~3x output tokens per user's caption wording). |
| CLASS-11 | 11 types + 5 domains | Python `Literal["feat","fix","refactor","perf","docs","test","build","ci","chore","security","revert"]` for type; `List[Literal["auth","db","ui","api","infra"]]` for domains. TS enums duplicated in `src/lib/graph/types.ts` or new `src/lib/graph/classifier-types.ts` (keep Phase 16 types file stable). |
| SETTING-01 | Settings page exposes `enableAiExplanations` toggle (default OFF) | Field already exists (`UserSettings.enableAiExplanations Boolean @default(false)` — schema line 280). Just need UI in `src/app/(dashboard)/settings/settings-client.tsx` — new "AI Features" card following existing `TagsCard` / `ScoutMinReposCard` component patterns. Also adds `aiDailyCapCents` numeric input (NEW field, needs migration). |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| FastAPI | existing | Python agent HTTP framework | Already hosts `/api/recommendations`, `/api/auth/*` — `/api/classify-commits` slots in |
| pydantic | existing | Strict JSON validation with `Literal` enums | `/api/recommendations` uses `model_validate_json` + per-item validate; same pattern extends to classifier |
| langfuse | existing | LLM tracing (root span + generation span per batch) | Every Claude call in the codebase goes through `langfuse.start_as_current_observation`; classifier inherits |
| Claude CLI (`@anthropic-ai/claude-code`) | existing | LLM invocation via subprocess | `_call_claude(prompt, model)` is the sole LLM entry point; reuse it |
| `p-queue` (TS) | `^8` | Concurrency cap — shared singleton from Phase 16-03 | Already caps sync at 4; classifier rides the same queue |
| Prisma + libsql adapter | existing | DB access | `CommitClassification` / `AIUsage` / `UserSettings` already modeled |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `cachedGitHubFetch` | existing | Per-commit diff-summary fetch (`GET /repos/o/n/commits/{sha}`) | Always — respects REST cache, 304 revalidation, token header |
| `withGitHubToken` | existing | 401 refresh wrapper for GitHub fetches | Wrap the diff-summary fetch loop |
| `queueFetch` | existing | Queue-wrapped GitHub fetch adapter | Use `queueFetch(url, token, userId)` from `@/lib/graph/sync/queue` |
| `logUsage` | existing | `AIUsage` writer | Call once per batch with token counts |
| `handleRateLimit` | existing | 429 backoff helper | Call on GitHub diff fetches (not on python-agent POSTs) |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Shared `p-queue` (4) | Separate classifier queue | User's locked decision is "cap at 4 concurrent BATCHES" via p-queue — sharing respects total external-I/O budget. Separate queue only if python agent proves rate-limited (it's local subprocess — unlikely). **Stick with shared.** |
| Claude CLI subprocess | Direct Anthropic SDK call | Deferred by user — CLI is already wired with Langfuse and `_call_claude`. SDK would bypass the CLI's cached Claude-Code auth. |
| Structured outputs (Claude tool-use) | Current prompt + Pydantic retry | Deferred explicitly; "only if parse failures become a real problem" |
| Delete watchdog row | Update status to 'unclassified' | Delete is simpler — pending query is `classification: { is: null }` regardless |

**Installation:**

No new dependencies. Everything is already installed.

## Architecture Patterns

### Recommended File Structure
```
python-agent/
├── main.py                       # +POST /api/classify-commits (mirror /api/recommendations shape)
└── models.py                     # +ClassifyRequest, ClassifyResult, ClassifyResponse, DiffSummary

prisma/
├── schema.prisma                 # CommitClassification.status + classifiedAt; UserSettings.aiDailyCapCents
└── migrations/<ts>_classifier/   # migration SQL

src/lib/graph/
├── classifier.ts                 # CLASSIFYING_VERSION constant + runClassifier() orchestrator
├── classifier/
│   ├── batch.ts                  # chunkCommits(20) + invokePythonAgent(batch)
│   ├── deterministic.ts          # isRevert(), isMerge(), deterministicLabel()
│   ├── diff-summary.ts           # fetchDiffSummary(sha) via queueFetch + truncation rule
│   ├── watchdog.ts               # resetStuckRows() — runs on boot + on each classifier run
│   ├── cap.ts                    # getRolling24hSpend() + projectBatchCost() + checkCap()
│   ├── trigger.ts                # onSyncComplete(repoId) auto-trigger hook
│   └── __tests__/
│       ├── batch.test.ts
│       ├── deterministic.test.ts
│       ├── diff-summary.test.ts
│       ├── watchdog.test.ts
│       ├── cap.test.ts
│       └── orchestrator.test.ts

src/app/api/
├── classify/repo/[owner]/[name]/route.ts  # POST — manual "Re-classify" trigger
└── ai/spend/route.ts                      # GET rolling 24h spend (side nav + Settings consume)

src/app/(dashboard)/settings/
└── settings-client.tsx           # +<AIFeaturesCard/> with toggle, cap input, progress bar

src/components/layout/
└── sidebar.tsx                   # +<AISpendIndicator/> (rolling 24h, polls /api/ai/spend)
```

### Pattern 1: Python agent endpoint mirrors `/api/recommendations`
**What:** Same Langfuse trace shape (root span "python-agent-classify-commits" + per-attempt "claude-cli-classification" generation span), same `for attempt in range(2)` retry-on-parse-error loop, same `_extract_json` + `model_validate_json`, same HTTP 502 on CLI error vs parse failure.

**Example (structure, not full code):**
```python
# Source: python-agent/main.py §/api/recommendations (lines 515-612)
@app.post("/api/classify-commits")
async def classify_commits(request: ClassifyRequest):
    model = "claude-haiku-4-5-20251001"
    prompt = _build_classifier_prompt(request.commits, request.includeExplanation)
    with langfuse.start_as_current_observation(as_type="span",
        name="python-agent-classify-commits", input={"batchSize": len(request.commits)}) as root_span:
        root_span.update(metadata={"model": model, "includeExplanation": request.includeExplanation})
        for attempt in range(2):
            with langfuse.start_as_current_observation(as_type="generation",
                name="claude-cli-classification", model=model, input=prompt) as gen:
                try:
                    raw = await _call_claude(prompt, model)
                    result = ClassifyResponse.model_validate_json(_extract_json(raw))
                    gen.update(output=result.model_dump(), metadata={"attempt": attempt+1})
                    root_span.update(output=result.model_dump())
                    return result
                except Exception as e:
                    if attempt == 0: continue
                    raise HTTPException(502, f"Invalid classifier response: {e}")
```

### Pattern 2: Orchestrator auto-trigger via `runSync` completion hook
**What:** `runSync` currently ends with `releaseSyncLock({status:'completed'})` in two places (happy path + staleness-skip path). Add a non-blocking call after the completed-path releaseSyncLock: `queueMicrotask(() => void runClassifier({repoId, userId}).catch(console.error))`. Do NOT await — the 202 response already returned; classifier runs in its own microtask, composable with `shouldAutoSync` skip logic.

**Where to plug in:** `src/lib/graph/sync/index.ts` line 236 (the final `await releaseSyncLock({status:'completed'...})` in the happy path). DO NOT trigger classifier on the staleness-skip path (line 123) — no new commits to classify.

### Pattern 3: Pending-commits query (CLASS-02 + CLASS-05)
**What:** `Commit` rows whose `CommitClassification` is null OR whose classifyingVersion is stale.
```typescript
// Pattern
const pending = await prisma.commit.findMany({
  where: {
    repoId,
    unreachable: false,
    OR: [
      { classification: { is: null } },
      { classification: { classifyingVersion: { lt: CLASSIFYING_VERSION } } },
    ],
  },
  select: { sha: true, message: true },
  orderBy: { committedAt: "desc" }, // newest first — most valuable to users
});
```

### Pattern 4: Hard cap pre-flight (user decision)
```typescript
// Before dequeuing each batch
const spend = await getRolling24hSpend();          // SUM(costEstimate) last 24h
const projected = projectBatchCost(20, settings.enableAiExplanations);
if ((spend + projected) >= capCents / 100) {
  return { paused: true, reason: "daily-cap-reached", resumesAt: rolloverTime() };
}
```

### Anti-Patterns to Avoid
- **Creating a second p-queue** — violates Plan 16-03's grep invariant (`grep "concurrency: 4" src/lib/graph/` must return exactly 1 match). Use the shared singleton from `@/lib/graph/sync/queue`.
- **Persisting diffSummary on the Commit row** — explicitly deferred; fetch at classify-time only.
- **Triggering classifier from the staleness-skip path in `runSync`** — no new commits means no pending rows; running classifier is wasted scheduling.
- **Writing `CommitClassification` rows for every merge/revert BEFORE checking LLM batch** — creates a race with watchdog. Write deterministic rows first (synchronous), THEN mark remaining pending commits `status='classifying'` in one transaction, THEN POST to python agent.
- **Using `modelUsed='claude-haiku-4-5-20251001'` for deterministic (non-LLM) merge/revert rows** — skews `AIUsage`/cost stats. Use `'deterministic-merge'` / `'deterministic-revert'` so queries can filter them out.
- **Putting classifier behind `shouldAutoSync`** — manual POST `/api/classify/repo/...` and the auto-trigger from sync completion run unconditionally; the `graphStalenessMs=0 Never` sentinel only applies to *sync*, not classification.
- **Fetching diff summaries for revert/merge commits** — wasteful; they never hit the LLM. Partition the pending list into {deterministic, LLM-bound} FIRST, then fetch diff summaries only for LLM-bound.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Concurrency cap for classifier | Fresh `p-queue`/semaphore | Shared `queue` from `@/lib/graph/sync/queue` | Plan 16-03 grep invariant; total external-I/O budget |
| 401 refresh on GitHub diff fetch | Manual retry loop | `withGitHubToken(userId, fn)` from `@/lib/graph/sync/token` | Already handles refresh_token OAuth + Account update |
| 429 backoff on GitHub diff fetch | Manual timer | `handleRateLimit()` from `@/lib/graph/sync/ratelimit` | Pauses the shared queue via `pauseUntil(resetAtMs)` — auto-resumes |
| Claude subprocess invocation | `asyncio.create_subprocess_exec` | `_call_claude(prompt, model)` from `python-agent/main.py:88` | Error-handled, Windows-path-aware via `_claude_cmd()` |
| JSON extraction from Claude output | Custom parser | `_extract_json(text)` from `python-agent/main.py:57` | Handles ```json fences, regex fallback |
| Cost estimation | Hardcoded in classifier | Extend `COST_PER_1K` dict in `src/lib/ai/usage-tracker.ts` + call `logUsage()` | Centralized pricing; existing `AIUsage` table |
| Background task scheduling | `setImmediate`/`setTimeout` | `queueMicrotask(() => void runClassifier(...))` | Phase 16 uses this exact pattern post-response |
| Langfuse tracing | Custom logging | `langfuse.start_as_current_observation` | Every LLM call in the codebase already does this |

**Key insight:** Every piece of plumbing for this phase exists. The phase is 80% composition of Phase 16 + existing Python-agent primitives, 20% net-new (schema `status` + `aiDailyCapCents`, classify-commits endpoint, settings UI, side-nav component).

## Common Pitfalls

### Pitfall 1: Schema migration gap — `status` field doesn't exist
**What goes wrong:** Current `CommitClassification` has no `status` field. Watchdog (CLASS-06) has nothing to reset; three-state machine can't work.
**Why it happens:** Phase 16-01 landed the classification table without the state machine (it was a Phase 17 concern).
**How to avoid:** Plan 1 of Phase 17 MUST include a migration adding `status String @default("classifying")` and a non-null `classifiedAt` default. Migration is additive (no data backfill needed — table is empty until Phase 17 writes to it). Watchdog alternative: DELETE stuck rows instead of UPDATE — simpler, no schema change needed. **Recommendation:** add `status` field anyway (one-time migration) because UI will want to show "classifying" state distinctly.

### Pitfall 2: `claude-haiku-4-5-20251001` missing from `COST_PER_1K` in `usage-tracker.ts`
**What goes wrong:** `logUsage` falls through to `default` rates ($0.001/$0.002 per 1K) and underestimates cap spend by ~5×. User's $5/day cap is effectively ~$25/day.
**Why it happens:** The recommendations feature pins the same model but uses the Python agent's pricing (not Next.js tracker) — the model was never added to the TS dict.
**How to avoid:** First task in plan 1 or 2: add `"claude-haiku-4-5-20251001": { input: 0.001, output: 0.005 }` to `src/lib/ai/usage-tracker.ts` (Anthropic pricing: $1/M input, $5/M output). **Verify with a grep test** that asserts the entry exists.

### Pitfall 3: Claude CLI may not honor `--temperature 0`
**What goes wrong:** CLASS-04 requires deterministic output but `_call_claude` invokes the CLI with `["--model", model, "-p", "--print"]` — no temperature flag. Two runs on the same prompt may diverge.
**Why it happens:** `@anthropic-ai/claude-code` CLI is session-based; temperature may not be controllable from CLI.
**How to avoid:** Investigate during plan 1: does the current CLI support `--temperature 0` or an env var? If not, options are (a) document that the CLI defaults are "effectively deterministic for structured JSON" and add a soft-determinism test that runs identical prompts twice and asserts identical output, (b) migrate `_call_claude` to use the Anthropic SDK directly with `temperature=0` explicit. **Planner decision point.** Keep scope contained: if the CLI works deterministically in practice, accept (a) with a follow-up note.

### Pitfall 4: Race between watchdog and in-flight batches
**What goes wrong:** Watchdog resets a row the classifier is currently processing. Classifier's write succeeds; watchdog's reset was overwritten — or vice versa, watchdog deletes a row the classifier's write then silently no-ops.
**Why it happens:** Two independent processes writing to the same row.
**How to avoid:** (a) Use `classifiedAt` timestamp comparison — watchdog ONLY resets rows where `classifiedAt < now() - 5min` AND `status='classifying'`. In-flight classifier updates `classifiedAt` when writing. (b) Watchdog runs BEFORE each classifier invocation (not a parallel timer) — serializes the two writers. **Recommendation:** (b), because (a) still has edge cases. Call `watchdog.resetStuckRows()` at the top of `runClassifier()` and in `instrumentation.ts` boot-time recovery.

### Pitfall 5: Merge-commit first-parent lookup when first-parent is also unclassified
**What goes wrong:** CONTEXT says "If first-parent has a CommitClassification row → inherit its type". But if processing newest-first and the first-parent hasn't been processed yet, the merge gets `type='chore'` incorrectly.
**Why it happens:** Newest-first ordering; parent always older than child.
**How to avoid:** Process in TWO passes: (1) LLM-bound commits (non-merge, non-revert) first — these fill in first-parent classifications. (2) Deterministic merge/revert pass last — first-parent lookup now sees the fresh data. Alternative: process deterministic reverts first (no dependency), then LLM batches, then deterministic merges last. **Recommendation:** reverts → LLM → merges (3 phases within one `runClassifier()` call).

### Pitfall 6: Rolling 24h spend query hotspot
**What goes wrong:** `SELECT SUM(costEstimate) FROM AIUsage WHERE createdAt > datetime('now','-24 hours')` runs on every batch dequeue + every side-nav page render. `AIUsage` lacks an index on `createdAt`.
**Why it happens:** Schema was defined for low-frequency monthly stats, not pre-flight checks.
**How to avoid:** Add `@@index([createdAt])` to `AIUsage` in the Phase 17 migration. Cache the spend in-memory with 5-second TTL in the side-nav + classifier (both read it frequently). Still cheap at SQLite scale but index + memo avoids surprises.

### Pitfall 7: GitHub diff-summary endpoint returns huge payloads (>5000 files)
**What goes wrong:** `GET /repos/o/n/commits/{sha}` returns up to 300 files by default; very large commits get truncated at the API. The `files` array is paginated via `page` param only for `compare`, not single-commit. Some large commits will have `files.length` capped at 300 with no indication.
**Why it happens:** GitHub REST API limit.
**How to avoid:** Accept the 300-file limit. CONTEXT's `>500 files / >10k lines` truncation rule already allows for it — GitHub's 300 is below 500, so in practice the orchestrator-side truncation fires only when commit stats indicate more but `files.length === 300`. Treat `files.length === 300` as "probably truncated"; use `Commit.changedFiles` (populated by Phase 16) as the authoritative count for the truncation marker.

### Pitfall 8: Python agent URL env mismatch
**What goes wrong:** `PYTHON_AGENT_URL` is used in `src/app/api/settings/claude-login/route.ts` but `src/app/api/ai/cli-status/route.ts` has a fallback `http://localhost:8010` — these may diverge. Classifier uses wrong URL in dev.
**Why it happens:** Two different default ports used historically (`8008`, `8010`).
**How to avoid:** Use `process.env.PYTHON_AGENT_URL` (required, no fallback) in the classifier; add a `.env.example` entry if missing. Crash early on missing URL rather than silently failing to connect.

## Code Examples

### Python agent Pydantic models (add to `python-agent/models.py`)
```python
# Source: extends python-agent/models.py pattern (Recommendation/RecommendationList)
from pydantic import BaseModel, Field
from typing import List, Literal, Optional

CommitType = Literal["feat","fix","refactor","perf","docs","test",
                     "build","ci","chore","security","revert"]
Domain = Literal["auth","db","ui","api","infra"]

class DiffFile(BaseModel):
    filename: str
    additions: int
    deletions: int
    status: str  # added|modified|removed|renamed

class TruncatedFiles(BaseModel):
    count: int
    linesOmitted: int

class DiffSummary(BaseModel):
    files: List[DiffFile]
    truncatedFiles: Optional[TruncatedFiles] = None

class CommitInput(BaseModel):
    sha: str
    message: str
    diffSummary: DiffSummary

class ClassifyRequest(BaseModel):
    commits: List[CommitInput]
    includeExplanation: bool = False

class ClassifyResult(BaseModel):
    sha: str
    type: CommitType
    domains: List[Domain] = Field(default_factory=list)
    explanation: Optional[str] = None

class ClassifyResponse(BaseModel):
    results: List[ClassifyResult]
```

### Rolling 24h spend query (cap enforcement)
```typescript
// Source: pattern from src/lib/ai/usage-tracker.ts getUsageStats
export async function getRolling24hSpendCents(): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const agg = await prisma.aIUsage.aggregate({
    where: { createdAt: { gte: since } },
    _sum: { costEstimate: true },
  });
  return Math.round((agg._sum.costEstimate ?? 0) * 100);
}
```

### Auto-trigger from `runSync` completion (Phase 16 hook)
```typescript
// Edit: src/lib/graph/sync/index.ts line 236 area
await releaseSyncLock({ jobId: args.jobId, status: "completed", lastError: null });
// Non-blocking classifier auto-trigger (CLASS-02 + user decision)
queueMicrotask(() => {
  import("@/lib/graph/classifier").then(({ runClassifier }) =>
    runClassifier({ repoId: args.repoId, userId: args.userId })
  ).catch((err) => console.error("classifier auto-trigger error:", err));
});
```

### Watchdog reset (call at start of `runClassifier` + in `instrumentation.ts`)
```typescript
// Source: pattern from src/lib/graph/sync/recovery.ts recoverOrphanedJobs
const FIVE_MIN_MS = 5 * 60 * 1000;
export async function resetStuckClassifications(): Promise<number> {
  const cutoff = new Date(Date.now() - FIVE_MIN_MS);
  const result = await prisma.commitClassification.deleteMany({
    where: { status: "classifying", classifiedAt: { lt: cutoff } },
  });
  return result.count;
}
```

### Deterministic merge/revert labeling
```typescript
export async function labelDeterministic(commit: { sha: string; message: string }, repoId: string) {
  // Revert
  if (commit.message.startsWith("Revert ")) {
    return writeClassification(commit.sha, "revert", [], "deterministic-revert");
  }
  // Merge (parents.length >= 2)
  const parentCount = await prisma.commitParent.count({ where: { childSha: commit.sha } });
  if (parentCount >= 2) {
    const firstParent = await prisma.commitParent.findFirst({
      where: { childSha: commit.sha, parentIndex: 0 },
      include: { parent: { include: { classification: true } } },
    });
    const inherited = firstParent?.parent.classification?.types;
    return writeClassification(
      commit.sha,
      inherited ? JSON.parse(inherited)[0] : "chore",
      [],
      "deterministic-merge"
    );
  }
  return null; // not deterministic
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Anthropic SDK direct | Claude CLI subprocess (`_call_claude`) | `/api/recommendations` precedent | Reuses Claude-Code auth session; no API key needed in env |
| Ad-hoc JSON parsing | Pydantic `Literal` enums + `model_validate_json` | `/api/recommendations` | Strict validation catches enum typos before DB write |
| Separate queues per subsystem | Shared `p-queue(4)` singleton | Phase 16-03 | One global cap on external-I/O abuse risk |
| 401 retry per-caller | `withGitHubToken(userId, fn)` wrapper | Phase 16-03 | One refresh path, Account row updated centrally |
| `setImmediate` for fire-and-forget | `queueMicrotask` | Phase 16-04 | Response returns before async work touches GitHub |

**Deprecated/outdated:**
- `/api/recommendations` uses `temperature=0.3` — do NOT copy that; CLASS-04 mandates `0`. Keep the retry/trace shape, not the hyperparameters.
- `src/lib/ai/usage-tracker.ts` `COST_PER_1K` table is stale — `claude-haiku-4-5-20251001` not present. Must add in Phase 17.

## Pricing Calibration (for projected batch cost constant)

**Claude Haiku 4.5 (`claude-haiku-4-5-20251001`) pricing per Anthropic (2026):**
- Input: **$1.00 per million tokens** = $0.001 per 1K
- Output: **$5.00 per million tokens** = $0.005 per 1K
- (Prompt caching: up to 90% savings — N/A here, batches differ)

**Estimated per-batch cost (20 commits, labels-only):**
- Prompt: system prompt + 3-5 few-shot (~800 tok) + 20 × (message ~50 tok + diffSummary ~200 tok ≈ 250 tok) = ~800 + 5000 = **~5800 input tokens**
- Response: 20 × (sha + type + 0-2 domains) ≈ 20 × 40 = **~800 output tokens**
- Cost: 5.8 × $0.001 + 0.8 × $0.005 = **~$0.0098 per batch** (~1 cent)

**With explanations ON (3× output per user's caption):**
- Response: ~2400 tokens; cost ≈ 5.8 × $0.001 + 2.4 × $0.005 = **~$0.0178 per batch** (~1.8 cents)

**Conservative projected batch cost for cap pre-flight:**
- Labels-only: **2 cents** (2× buffer)
- With explanations: **4 cents** (2× buffer)

**$5/day default cap ÷ 2¢/batch = ~250 batches = ~5,000 commits/day labels-only.** Adequate for single-user local use.

## Open Questions

1. **Does Claude CLI honor `--temperature 0`?**
   - What we know: `_call_claude` currently does not pass `--temperature`. `/api/recommendations` works acceptably without it but its `temperature=0.3` default is independent of the CLI flag.
   - What's unclear: whether the Claude Code CLI surfaces the parameter.
   - Recommendation: First RED test in plan 1 writes two identical prompts and asserts byte-identical output; if it fails, add `--temperature 0` flag and re-test; if still fails, migrate to SDK direct call (scope creep — flag to user).

2. **Should the classifier error surface a new DB field or reuse `SyncJob.lastError`?**
   - What we know: Phase 16's `SyncJob` tracks sync errors; classifier is triggered from sync but runs independently.
   - What's unclear: whether a `ClassifierJob` row (symmetric to `SyncJob`) is worth the schema overhead.
   - Recommendation: Start simple — log to `console.error` + write a row to a new `AIUsage` entry with a null model field for errors, OR add `lastClassifierError` to `UserSettings` (scoped per user, not per run). Planner decides.

3. **Watchdog: DELETE stuck rows or UPDATE status?**
   - What we know: DELETE simplifies the pending query (`classification: { is: null }` catches them). UPDATE preserves a classification history.
   - What's unclear: whether Phase 19's UI wants to distinguish "retry-after-stuck" from "never classified".
   - Recommendation: DELETE. Phase 19 only needs to know current state; history is in AIUsage.

4. **Side-nav spend indicator: shared component or bespoke?**
   - User discretion. Recommendation: extract `<SpendProgress cents={current} capCents={cap} />` as shared component, rendered at two sizes (compact for sidebar, full for Settings).

5. **Is the manual "Re-classify commits" button a repo-page component or a Settings button?**
   - CONTEXT says "on the repo page". No existing repo-page layout file identified in research; assume the repo tab layout from v1.1 hosts it. Planner to confirm location during plan 3.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (Next.js) + pytest-not-yet-adopted (Python agent has no unit tests currently) |
| Config file | `vitest.config.ts` at repo root; Python agent uses FastAPI integration via manual curl + Langfuse trace review |
| Quick run command | `npx vitest run src/lib/graph/classifier/__tests__/ src/app/api/classify/ src/app/api/ai/spend/` |
| Full suite command | `npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CLASS-01 | POST /api/classify-commits returns `{results:[...]}` for a 2-commit batch | integration (mock subprocess) | manual `curl localhost:PORT/api/classify-commits` OR Python test (new) | ❌ Wave 0 |
| CLASS-02 | Orchestrator chunks 45 pending into 3 batches (20+20+5) | unit | `npx vitest run src/lib/graph/classifier/__tests__/batch.test.ts` | ❌ Wave 0 |
| CLASS-03 | Shared queue remains concurrency=4 (no second queue created) | grep invariant | `grep -r "concurrency: 4" src/lib/graph/ \| wc -l` == 1 | ❌ Wave 0 |
| CLASS-04 | Two identical prompts → identical output (determinism smoke test) | integration (live CLI) | manual — `node scripts/classifier-determinism.mjs` (or skipped in CI) | manual-only |
| CLASS-05 | Bumping CLASSIFYING_VERSION re-classifies all rows; unchanged version skips | unit | `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts` | ❌ Wave 0 |
| CLASS-06 | Watchdog deletes rows status='classifying' older than 5 min | unit | `npx vitest run src/lib/graph/classifier/__tests__/watchdog.test.ts` | ❌ Wave 0 |
| CLASS-07 | AIUsage row written per batch with feature='classifier' + correct token counts | unit (prisma mock) | `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts` | ❌ Wave 0 |
| CLASS-08 | `Revert foo` → type=revert, 0 LLM calls; 2-parent commit → merge path, 0 LLM calls | unit | `npx vitest run src/lib/graph/classifier/__tests__/deterministic.test.ts` | ❌ Wave 0 |
| CLASS-09 | includeExplanation=true → response has explanation string | integration (mock) | orchestrator.test.ts | ❌ Wave 0 |
| CLASS-10 | includeExplanation=false → explanation is null; no extra tokens | unit | batch.test.ts | ❌ Wave 0 |
| CLASS-11 | Pydantic rejects type='foo' or domain='xyz' | Python unit | `python -m pytest python-agent/tests/test_classifier.py` (new) | ❌ Wave 0 |
| SETTING-01 | Settings page toggle writes `enableAiExplanations` | integration | `npx vitest run src/app/\(dashboard\)/settings/__tests__/` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run <specific test file>` (<5s)
- **Per wave merge:** `npx vitest run src/lib/graph/classifier/ src/app/api/classify/ src/app/api/ai/spend/ src/app/\(dashboard\)/settings/` (~20s)
- **Phase gate:** Full suite `npx vitest run` green + `npx tsc --noEmit` clean + manual Claude CLI determinism check before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/lib/graph/classifier/__tests__/batch.test.ts` — covers CLASS-02, CLASS-10
- [ ] `src/lib/graph/classifier/__tests__/deterministic.test.ts` — covers CLASS-08
- [ ] `src/lib/graph/classifier/__tests__/diff-summary.test.ts` — covers diff fetch + truncation rule
- [ ] `src/lib/graph/classifier/__tests__/watchdog.test.ts` — covers CLASS-06
- [ ] `src/lib/graph/classifier/__tests__/cap.test.ts` — covers hard-cap enforcement
- [ ] `src/lib/graph/classifier/__tests__/orchestrator.test.ts` — covers CLASS-05, CLASS-07, cross-cutting flow
- [ ] `src/app/api/classify/repo/[owner]/[name]/__tests__/route.test.ts` — covers manual re-classify endpoint
- [ ] `src/app/api/ai/spend/__tests__/route.test.ts` — covers spend indicator feed
- [ ] `python-agent/tests/test_classifier.py` — NEW Python test file; requires pytest install (`pip install pytest httpx` + `requirements.txt` update). Alternative: defer Python tests, rely on Pydantic runtime validation (planner's call — leans defer).
- [ ] `src/app/(dashboard)/settings/__tests__/ai-features-card.test.tsx` — covers SETTING-01 UI interaction
- [ ] Migration file in `prisma/migrations/<timestamp>_classifier_status/` — adds `CommitClassification.status`, `CommitClassification.classifiedAt` (if not already a DateTime with @updatedAt semantics), `UserSettings.aiDailyCapCents Int @default(500)`, `AIUsage @@index([createdAt])`
- [ ] `src/lib/ai/usage-tracker.ts` — `COST_PER_1K` entry for `claude-haiku-4-5-20251001`

## Sources

### Primary (HIGH confidence)
- `prisma/schema.prisma` lines 260-284 (UserSettings), 327-336 (AIUsage), 358-475 (Commit/CommitParent/CommitClassification) — schema shape verified
- `python-agent/main.py` lines 57-106 (`_extract_json`, `_call_claude`), lines 515-612 (`/api/recommendations` Langfuse+retry template)
- `python-agent/models.py` — Pydantic pattern reference
- `src/lib/graph/sync/index.ts` lines 101-251 — `runSync` 7-step sequence; classifier plugs in at line 236
- `src/lib/graph/sync/queue.ts` — shared `p-queue(4)` singleton + `queueFetch`/`queueGraphQL` wrappers
- `src/lib/graph/sync/token.ts` — `withGitHubToken` 401 refresh wrapper
- `src/lib/graph/sync/ratelimit.ts` — `handleRateLimit` for 429 backoff
- `src/lib/ai/usage-tracker.ts` — `logUsage` + `COST_PER_1K` (pricing gap identified)
- `src/lib/ai/recommendations.ts` — alternative (non-python-agent) provider path; not used by classifier
- `.planning/phases/16-data-layer-sync-foundation/16-01-SUMMARY.md` — schema + DTO contracts
- `.planning/phases/16-data-layer-sync-foundation/16-03-SUMMARY.md` — p-queue singleton invariant, token/rate-limit helpers
- `.planning/phases/16-data-layer-sync-foundation/16-04-SUMMARY.md` — `runSync` completion hook, `queueMicrotask` pattern
- `.planning/phases/17-ai-commit-classifier/17-CONTEXT.md` — authoritative user decisions

### Secondary (MEDIUM confidence)
- [Anthropic Claude Haiku 4.5 pricing](https://www.anthropic.com/claude/haiku) — $1/M input, $5/M output (2026)
- [Claude API Pricing 2026](https://platform.claude.com/docs/en/about-claude/pricing) — cross-checked

### Tertiary (LOW confidence)
- Claude CLI `--temperature` flag support — NOT verified in this research; flagged as Open Question #1

## Metadata

**Confidence breakdown:**
- User constraints section: HIGH — verbatim from CONTEXT.md
- Standard stack: HIGH — every library/helper verified in source code
- Architecture: HIGH — patterns cross-referenced with Phase 16 SUMMARY files
- Pitfalls: HIGH — all rooted in observed code or CONTEXT.md directives
- Pricing calibration: MEDIUM — depends on Anthropic pricing staying current (verified 2026)
- Open Question 1 (CLI temperature): LOW — requires live verification

**Research date:** 2026-04-21
**Valid until:** 2026-05-21 (30 days — stack is stable, only Claude CLI temperature flag + Anthropic pricing could drift)
