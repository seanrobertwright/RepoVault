# Phase 17: AI Commit Classifier - Context

**Gathered:** 2026-04-21
**Status:** Ready for planning

<domain>
## Phase Boundary

Every synced commit receives a deterministic type label (1 of 11) and zero-or-more domain tags (from 5) — optionally plus a one-line explanation — from the existing Python Scout agent. Results are cached forever on `sha + classifyingVersion`, bypass the LLM for merges and reverts, and are protected from cost runaway by batch/concurrency caps **and** a user-configurable hard daily spend cap.

**In scope:** classifier endpoint in `python-agent/main.py`, Next.js orchestrator `src/lib/graph/classifier.ts`, watchdog, `enableAiExplanations` Settings toggle with new "AI Features" section, hard-cap enforcement, always-visible spend indicator.

**Out of scope:** per-repo settings, diff persistence in the Commit table (that is a Phase 16 schema concern), AI-badge rendering in the graph canvas (Phase 19).

</domain>

<decisions>
## Implementation Decisions

### Diff representation sent to the LLM
- **Input shape per commit:** message + full list of changed file paths + per-file `additions` / `deletions` / `status`. **No diff body.**
- **Large-diff truncation:** when a commit has >500 files or >10k total lines changed, sort by `additions+deletions` DESC, keep top 50, append a `truncatedFiles: {count, linesOmitted}` marker. LLM still runs.
- **Merge commits:** ALL merges (including octopus, `parents.length >= 2`) bypass the LLM per CLASS-08. Deterministic labeling:
  - If first-parent has a `CommitClassification` row → inherit its `type`, `domains=[]`.
  - Else → `type='chore'`, `domains=[]`.
- **Revert commits:** message prefix `Revert ` (exact, case-sensitive) → `type='revert'`, `domains=[]`, no LLM call.

### Diff source & ownership
- **Next.js fetches diff summaries at classify-time** via `GET /repos/{owner}/{name}/commits/{sha}`, extracting `files[].filename`, `additions`, `deletions`, `status`.
- Reuses `cachedGitHubFetch` + the shared `p-queue` (concurrency 4) from Phase 16-03.
- Python agent **never** touches the GitHub API. Tokens stay on the Next.js side per Phase 16's boundary.
- **Do NOT add a `diffSummary` column to the Commit table.** If diff-persistence becomes necessary, it belongs to a future Phase 16.x, not Phase 17.

### Model & prompt shape
- **Pinned model:** `claude-haiku-4-5-20251001`. Same model currently used by `/api/recommendations`. Label constant in Python so a single edit re-pins.
- **Temperature:** `0`. Locked by CLASS-04.
- **Batch strategy:** **one prompt per 20-commit batch**, one JSON response covering all 20. Matches CLASS-02. Pydantic validates the full array.
- **Parallelism:** 4 concurrent batches via `p-queue` on the Next.js side (CLASS-03).
- **Few-shot:** include 3–5 curated examples in the system prompt covering edge cases:
  - `feat` vs `fix` when message is ambiguous
  - `docs`-only change living under `src/`
  - `test` when only `*.test.*` / `__tests__/` files touched
  - `security` signal (auth, CVE, sanitize, escape)
  - Merge/revert examples are **not** included (those bypass the LLM).
- **Output constraints:** strict Pydantic with `Literal` enums for type and each domain. On validation failure: 1 retry, then batch is abandoned (see failure handling below).
- **Langfuse trace per batch** — mirrors `/api/recommendations` pattern (root span + generation span per attempt).

### Failure & fallback
- **Bad JSON after 1 retry:** leave all 20 rows unclassified (`CommitClassification IS NULL`). Log an `AIUsage` row with an error flag so failed spend is accounted for. Next classifier run retries these commits.
- **Partial batch success (valid JSON, some invalid type/domain enum values):** write the valid commits to `CommitClassification`, leave the invalid ones `NULL`. Per-item Pydantic validation, not all-or-nothing.
- **Per-commit state machine (three states):**
  - no `CommitClassification` row → **unclassified** (neutral fallback badge in UI)
  - row with `status='classifying'` → **in-flight** (pending indicator)
  - row with valid `type` → **classified** (type badge)
  - The `status` field lives on the classification row; watchdog resets `classifying` rows older than 5 minutes (CLASS-06).
- **Python agent unreachable (5xx, timeout, connection refused):** exponential backoff in `classifier.ts` (match Phase 16-03 rate-limit helper). After N consecutive failures the run stops cleanly; the latest `SyncJob.lastError` (or a dedicated classifier error surface — planner to decide) records the reason. Rows stay `NULL` for next run.

### Trigger & cost controls
- **Triggers:**
  1. **Auto** — fires when a `SyncJob` transitions to `completed`. Plug into Phase 16's orchestrator completion hook.
  2. **Manual** — "Re-classify commits" button on the repo page. Useful after bumping `classifyingVersion` or after transient failures.
- **`classifyingVersion` bump:** hardcoded constant in `src/lib/graph/classifier.ts` (e.g., `export const CLASSIFYING_VERSION = 1`). Bumping = code change + commit. Triggers full re-classify on next run. No UI surface.
- **Hard daily cap (NEW UserSettings fields):**
  - `aiDailyCapCents: Int @default(500)` — default **$5.00/day**. Stored in cents to avoid float drift.
  - Enforcement window: **rolling 24h**, `SELECT SUM(costEstimate) FROM AIUsage WHERE createdAt > datetime('now', '-24 hours')`.
  - Pre-flight check before dequeuing each batch: if `spend + projected_batch_cost >= cap`, stop dequeuing.
  - **Cap hit behavior:** current in-flight batch completes, then the classifier pauses. UI surfaces a banner: `"Daily AI cap reached — resumes at {rollover_time}"`. User can raise cap in Settings to resume immediately.
  - Projected batch cost uses a conservative constant (e.g., assume max tokens per batch) — planner to calibrate against Haiku 4.5 pricing.

### Settings UI
- **New section** on the Settings page titled **"AI Features"**.
- First controls in the section:
  - `enableAiExplanations` toggle (default **OFF**). Caption: "Generate a one-line AI explanation per commit. Increases token usage roughly 3x."
  - `aiDailyCapCents` numeric input (rendered as dollars). Caption: "Classifier pauses when 24h spend hits this amount."
- **Live spend indicator inside the section:** `"$X.XX of $Y.YY used (last 24h)"` with a progress bar. Queries rolling-24h AIUsage sum.
- **Always-visible spend indicator in the side nav** — same rolling-24h number, compact form (e.g., `AI: $0.43/$5.00`). Visible on every page so cost is never out of sight. **Preferred location per user: side nav (always visible), not footer.**

### Claude's Discretion
- Exact prompt wording for the system message (few-shot examples, rule list structure).
- Precise error-surface shape when the Python agent is down (new field vs reusing `SyncJob.lastError` — planner to decide).
- Whether the side-nav spend indicator is a shared component with the Settings progress bar or bespoke.
- Whether `classifyingVersion` should also be exposed as a debug-mode indicator somewhere.
- Exact exponential-backoff parameters for Python agent retries (reuse Phase 16-03 defaults is fine).

</decisions>

<specifics>
## Specific Ideas

- "Side nav is better because it's always visible" — user prefers the AI spend indicator in the side nav over a footer; always-on observability is the goal.
- Reuse the recommendations endpoint's structure in `python-agent/main.py` (Langfuse root-span + generation-span, Pydantic validate, retry-on-parse-error).
- Default cap $5/day (not $1) — user intends active usage.
- Hard cap, not soft warning. User explicitly overrode the recommended soft-cap option.

</specifics>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase 17 scope & requirements
- `.planning/ROADMAP.md` §"Phase 17: AI Commit Classifier" — goal, description, success criteria, requirements list
- `.planning/REQUIREMENTS.md` — CLASS-01 through CLASS-11, SETTING-01 (lines ~35–45, ~91)

### Upstream contracts (Phase 16)
- `.planning/phases/16-data-layer-sync-foundation/16-01-SUMMARY.md` — Prisma schema additions (`CommitClassification`, `AIUsage`), WAL pragmas, shared DTOs (`src/lib/graph/types.ts`)
- `.planning/phases/16-data-layer-sync-foundation/16-03-SUMMARY.md` — shared p-queue singleton, rate-limit backoff helpers (`src/lib/graph/sync/queue.ts`, `ratelimit.ts`, `token.ts`), per-commit PR enrichment pattern (`enrich-prs.ts`) — the p-queue and backoff patterns are the template for classifier concurrency
- `.planning/phases/16-data-layer-sync-foundation/16-04-SUMMARY.md` — orchestrator completion hook (where auto-trigger plugs in), `SyncJob.lastError` surface
- `prisma/schema.prisma` — `CommitClassification` (lines ~466–475), `AIUsage` (lines ~327–336), `Commit`, `CommitParent` (for merge/parent lookups)

### Existing Python agent patterns to mirror
- `python-agent/main.py` §`/api/recommendations` (lines ~515+) — Langfuse trace shape, Pydantic validation, retry-on-parse-error, `_call_claude` helper, model pinning pattern
- `python-agent/models.py` — Pydantic schema conventions
- `src/lib/cachedGitHubFetch.ts` (or wherever the REST cache lives — scout during research) — reuse for per-commit diff-summary fetches

### Project-level
- `.planning/PROJECT.md` — vision, non-negotiables
- `CLAUDE.md` — RLM Navigator usage, worktree safety

[Note: no dedicated ADR or feature doc exists for the classifier yet; the ROADMAP description + REQUIREMENTS IDs are the authoritative spec. A feature doc may emerge from planning.]

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`python-agent/main.py` `_call_claude`** — wraps the Claude CLI with error handling. Classifier endpoint uses the same helper; no new SDK integration required.
- **`python-agent/main.py` `/api/recommendations`** — full template: Langfuse root + generation spans, Pydantic validate, retry-on-parse-fail, attempt metadata. Copy the shape for `/api/classify-commits`.
- **`src/lib/graph/sync/queue.ts`** (Phase 16-03) — shared p-queue(4) singleton. Classifier MUST import this (not create its own queue) so GitHub diff fetches stay under the same global cap as sync.
- **`src/lib/graph/sync/ratelimit.ts`** (Phase 16-03) — 429 / backoff helpers. Reusable for Python-agent 5xx backoff.
- **`AIUsage` table** — already established by earlier phases. Classifier just inserts rows with `feature='classifier'`, `provider='anthropic'`, `model='claude-haiku-4-5-20251001'`, real or projected token counts + cost.
- **`CommitClassification` table** — schema landed in Phase 16-01. Needs a `status` field check — if absent, planner adds it (migration) to support the three-state machine.
- **Settings page** — reuse existing section/toggle components. Phase 12 established the Settings layout patterns; Phase 15 added AI-related surfaces.

### Established Patterns
- **Single-user local app** — no multi-tenant cost accounting needed; `AIUsage` is the single source of truth.
- **Token on the Next side** — Phase 16 explicitly kept GitHub auth on Next.js. Classifier must respect this: Python agent gets `{sha, message, diffSummary}` pre-fetched.
- **Langfuse-traced generations** — every LLM call goes through `langfuse.start_as_current_observation`. Classifier inherits.
- **Deterministic + cached** — `classifyingVersion` cache key matches the sync worker's staleness-sentinel pattern. Bumping a version = full re-work.

### Integration Points
- **Phase 16 orchestrator** (`src/lib/graph/sync/index.ts`) — `runSync` completion path must call the classifier (new step appended, non-blocking of the POST 202 response).
- **Phase 16 instrumentation.ts** — if a running classifier run is orphaned on process kill, it needs the same recovery treatment as `SyncJob`; the classification-status watchdog (CLASS-06) handles the row-level case but an in-flight run may need a `ClassifierJob` row — planner to decide.
- **Settings page** — new "AI Features" section + two new UserSettings fields (`enableAiExplanations` already exists per Phase 16-01; `aiDailyCapCents` is new).
- **Side nav** — new always-visible AI spend indicator. Shared rolling-24h query with the Settings progress bar.
- **Commit drawer / graph UI** (Phase 19) — consumes `CommitClassification`. Phase 19 can stub neutral badges; classifier output populates them. Not a Phase 17 integration, but the three-state machine is the contract Phase 19 relies on.

</code_context>

<deferred>
## Deferred Ideas

- **Per-repo classifier settings** — UserSettings only for now (SETTING-01).
- **Two-stage pipeline** (Haiku labels + Sonnet explanations when enabled) — revisit after Phase 19 surfaces quality feedback.
- **Diff-body-to-LLM option** — if paths+stats-only proves too coarse, add a tier that includes truncated patches. Would add a new UserSettings field or classifyingVersion bump.
- **Persist `diffSummary` on the Commit row** — only if classify-time fetch proves too slow or re-classify pressure is high. Phase 16.x concern.
- **Monthly cost view / historical charts** — Phase 15 has the surfaces; a richer AI-spend dashboard can layer on later.
- **Tool-use / structured-output API** instead of CLI + Pydantic retry — architectural rework; only if parse failures become a real problem.
- **Circuit breaker with cooldown** for Python agent downtime — exponential backoff is sufficient for single-user local.
- **classifyingVersion as a user-visible setting** — keep dev-controlled unless a real use case emerges.

</deferred>

---

*Phase: 17-ai-commit-classifier*
*Context gathered: 2026-04-21*
