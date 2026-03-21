# Phase 3 Design — Actions/CI-CD + AI Layer

## Overview

Phase 3 adds GitHub Actions workflow monitoring/management and an AI-powered intelligence layer across the entire application. Both sub-projects are scoped together and built in order: Foundation → Actions → AI.

## Decisions

- **Build order**: Foundation (AI provider abstraction) → Actions/CI-CD UI → AI features across all pages
- **AI providers**: Configurable — Claude API, GitHub Models, OpenAI, OpenRouter, Ollama, any OpenAI-compatible endpoint. Three adapters: Anthropic SDK, GitHub Models (Azure auth), OpenAI-compatible (covers the rest).
- **Actions UI**: Single "Actions" tab in viewer layout with nested sub-views
- **AI UI**: Inline contextual features throughout existing pages + settings panel for provider config/usage
- **Log viewer**: Hybrid — tail ~500 lines on open, "load full" button, auto-refresh for running jobs
- **Real-time updates**: Smart polling — 5s for in-progress runs, stop when complete
- **Code intelligence**: web-tree-sitter client-side parsing. Languages at launch: TypeScript/JavaScript, Python, Go, Rust, Java, C/C++
- **Cross-file go-to-definition**: Best-effort exact-name matching scoped by language, not a real LSP

## Phase 3A — Foundations

### AI Provider Abstraction

Location: `src/lib/ai/`

```
src/lib/ai/
  provider.ts          — Provider interface + factory
  providers/
    anthropic.ts       — Claude API adapter
    github-models.ts   — GitHub Models adapter
    openai-compat.ts   — OpenAI-compatible (OpenAI, OpenRouter, Ollama, custom)
  ai-settings.ts       — Settings from DB
  usage-tracker.ts     — Token usage logging
```

Provider interface:

```typescript
interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface ChatOptions {
  model?: string
  maxTokens?: number
  temperature?: number
  signal?: AbortSignal
}

interface AIResponse {
  content: string
  usage: { inputTokens: number; outputTokens: number }
  model: string
}

interface AIChunk {
  type: 'text' | 'error' | 'done'
  content: string          // text content for 'text', error message for 'error', empty for 'done'
  usage?: { inputTokens: number; outputTokens: number }  // present on 'done' chunk
}

interface AIProvider {
  chat(messages: Message[], options?: ChatOptions): Promise<AIResponse>
  streamChat(messages: Message[], options?: ChatOptions): AsyncIterable<AIChunk>
}
```

Streaming errors are communicated via `AIChunk` with `type: 'error'`. The iterator also throws on unrecoverable errors (network failure, auth). Adapters normalize provider-specific error shapes into this contract.

`useAIProvider()` returns:

```typescript
interface AIProviderContext {
  provider: AIProvider | null     // null if not configured
  config: AISettingsConfig        // current settings (provider name, model, feature toggles)
  isConfigured: boolean
}
```

### AI Settings

Stored in SQLite via Prisma migration. New model:

```prisma
model AISettings {
  id          Int      @id @default(1)
  provider    String   @default("none")    // "anthropic" | "github-models" | "openai-compat" | "none"
  apiKey      String   @default("")        // encrypted with AES-256-GCM
  model       String   @default("")
  endpointUrl String   @default("")        // custom endpoint for openai-compat
  features    String   @default("{}")      // JSON: per-feature enable/disable toggles
  updatedAt   DateTime @updatedAt
}
```

**API key encryption**: AES-256-GCM using a key derived from `AI_ENCRYPTION_KEY` env var (required when AI features are enabled). Encryption/decryption happens server-side in the settings API route — keys are never sent to the client. If `AI_ENCRYPTION_KEY` is not set, AI features are disabled and the settings page shows a setup prompt.

API route: `src/app/api/settings/ai/route.ts` (GET/PUT)

### Token Usage Tracker

New Prisma model:

```prisma
model AIUsage {
  id          Int      @id @default(autoincrement())
  feature     String                       // "pr-summary", "code-review", "triage", etc.
  provider    String
  model       String
  inputTokens Int
  outputTokens Int
  costEstimate Float                       // estimated USD cost
  createdAt   DateTime @default(now())
}
```

- Logged automatically by the provider factory after each `chat`/`streamChat` call
- Queryable for the settings page usage display
- API route: `src/app/api/settings/ai/usage/route.ts` (GET with date range filter)

## Phase 3B — Actions/CI-CD

### API Routes

Location: `src/app/api/github/actions/`

Full resolved paths with disambiguated dynamic segments:

| Route | Methods | Purpose |
|-------|---------|---------|
| `workflows/route.ts` | GET | List workflows for a repo |
| `runs/route.ts` | GET | List workflow runs (filter: branch, event, status) |
| `runs/[runId]/route.ts` | GET, POST | Run detail, re-run |
| `runs/[runId]/jobs/route.ts` | GET | Jobs for a run |
| `runs/[runId]/artifacts/route.ts` | GET | Artifacts list for a run |
| `jobs/[jobId]/logs/route.ts` | GET | Job logs (download zip, extract, return text) |
| `artifacts/[artifactId]/route.ts` | GET | Download a specific artifact by artifact ID |
| `dispatch/route.ts` | POST | Trigger workflow_dispatch |
| `secrets/route.ts` | GET, PUT, DELETE | Repo secrets |
| `variables/route.ts` | GET, POST, PATCH, DELETE | Repo variables |
| `environments/route.ts` | GET | List environments |
| `environments/[envName]/route.ts` | GET, PUT | Environment config (protection rules, reviewers) |
| `runners/route.ts` | GET | Self-hosted runners |

All routes use `withGitHubSession` for auth. Log fetching handles zip extraction server-side.

**Secrets encryption flow**: Server-side. The `secrets/route.ts` PUT handler fetches the repo's public key from GitHub (`GET /repos/{owner}/{repo}/actions/secrets/public-key`), encrypts the secret value using `libsodium-wrappers` (tweetnacl-compatible), then sends the encrypted value + key ID to GitHub's create/update secret endpoint. The client sends plaintext — encryption is fully server-side. Package dependency: `libsodium-wrappers`.

### Pages

Location: `src/app/(viewer)/[owner]/[repo]/actions/`

| Route | Page |
|-------|------|
| `page.tsx` | Workflow list + recent runs |
| `workflows/[workflowId]/page.tsx` | Runs for a specific workflow |
| `runs/[runId]/page.tsx` | Run detail (jobs as visual pipeline) |
| `runs/[runId]/jobs/[jobId]/page.tsx` | Job detail with log viewer |
| `settings/page.tsx` | Secrets, variables, environments, runners |

### Components

Location: `src/components/actions/`

| Component | Purpose |
|-----------|---------|
| `workflow-list.tsx` | Workflows with last run status |
| `run-list.tsx` | Filterable run history |
| `run-detail.tsx` | Run overview — jobs as DAG pipeline (see below) |
| `job-detail.tsx` | Step-by-step breakdown with status icons |
| `log-viewer.tsx` | Hybrid log viewer with search, ANSI colors |
| `artifact-list.tsx` | Downloadable artifacts table |
| `dispatch-dialog.tsx` | Form for workflow_dispatch inputs (see below) |
| `secrets-manager.tsx` | CRUD table for secrets (masked values) |
| `variables-manager.tsx` | CRUD table for variables |
| `environments-list.tsx` | Environment cards with protection rules |
| `runners-list.tsx` | Self-hosted runner status table |
| `run-status-badge.tsx` | Reusable status indicator |

**Run detail pipeline visualization**: Jobs are rendered as a DAG based on their `needs` dependencies from the GitHub API response. Jobs with no dependencies are in the first column, jobs that depend on them in the next column, and so on. Matrix jobs are shown as grouped rows within a single node. Each node shows job name, status icon, and duration. Rendered with CSS flexbox/grid — no third-party graph library needed, since GitHub Actions DAGs are shallow (rarely more than 3-4 levels deep). Click a job node to navigate to the job detail page.

**Dispatch dialog inputs**: The `workflow_dispatch` event's inputs schema is available from GitHub's `GET /repos/{owner}/{repo}/actions/workflows/{id}` response (the workflow YAML is returned as a string). The dispatch dialog:
1. Fetches the workflow definition
2. Parses the YAML `on.workflow_dispatch.inputs` section (using `yaml` npm package)
3. Renders form fields based on input types: text input for `string`, checkbox for `boolean`, dropdown for `choice` (with `options`), dropdown for `environment`
4. Submits to the dispatch API route with the collected input values

### Log Viewer Behavior

- Opens showing tail ~500 lines
- "Load full log" button at top
- Auto-refresh toggle: polls every 5s for running jobs, stops when complete
- Client-side search within logs
- ANSI color code rendering (using `ansi-to-html` or similar lightweight package)

### Smart Polling

Uses TanStack Query `refetchInterval` callback + `refetchIntervalInBackground: true`:
- In-progress/queued runs: 5s interval
- Completed runs: return `false` to stop polling
- Background tabs: callback checks `document.visibilityState === 'hidden'` and returns 30s instead of 5s

### TanStack Query Hooks

Location: `src/hooks/use-actions.ts`

```
useWorkflows(owner, repo)
useWorkflowRuns(owner, repo, opts)
useRun(owner, repo, runId)
useRunJobs(owner, repo, runId)
useJobLogs(owner, repo, jobId)
useArtifacts(owner, repo, runId)
useSecrets(owner, repo)
useVariables(owner, repo)
useEnvironments(owner, repo)
useRunners(owner, repo)
```

Mutations: `useDispatchWorkflow`, `useRerunWorkflow`, `useCreateSecret`, `useDeleteSecret`, `useCreateVariable`, `useUpdateVariable`, `useDeleteVariable`

### Zustand Store

Location: `src/stores/actions-ui.ts`

UI-only state: selected job, log scroll position, search term, expanded/collapsed steps, auto-refresh toggle.

## Phase 3C — AI Layer

### Code Intelligence

Location: `src/lib/code-intelligence/`

```
parser.ts              — web-tree-sitter init + grammar loading
languages.ts           — Language → grammar mapping + query definitions
symbol-extractor.ts    — AST → symbol list per language
definition-finder.ts   — Cross-file definition search
```

WASM grammars in `public/tree-sitter-grammars/` — loaded lazily per language.

Supported languages: TypeScript/JavaScript, Python, Go, Rust, Java, C/C++.

Components:
- `src/components/ai/symbol-outline.tsx` — sidebar on blob view
- `src/components/ai/definition-link.tsx` — clickable symbol with hover preview

**Cross-file symbol API**: `src/app/api/github/symbols/route.ts`

Request: `GET ?owner=X&repo=Y&symbol=functionName&language=typescript`
Response:
```typescript
interface SymbolMatch {
  path: string           // file path in repo
  name: string           // symbol name
  kind: string           // "function" | "class" | "method" | "type" | "variable"
  line: number           // line number
  context: string        // surrounding code snippet (3 lines)
}
// Returns: SymbolMatch[]
```

Matching strategy: exact name match on function/class/type/method definitions, scoped by language grammar. Searches the repo tree via GitHub API, fetching and parsing candidate files (limited to 20 files max per query to stay within rate limits).

### Embedding Infrastructure

For semantic search and Enhanced Scout, embeddings are generated via the configured AI provider's embedding endpoint (most providers support this). Storage in SQLite:

```prisma
model Embedding {
  id          Int      @id @default(autoincrement())
  repoFullName String
  contentType String              // "code-file" | "issue" | "pr" | "readme"
  contentId   String              // file path, issue number, etc.
  embedding   Bytes               // serialized Float32Array
  model       String              // model used to generate
  createdAt   DateTime @default(now())
  @@unique([repoFullName, contentType, contentId])
}
```

**Embedding generation pipeline**:
- **On-demand**: When semantic search is triggered, embed the query and compare against stored embeddings using cosine similarity (computed in JS — SQLite doesn't need vector extensions for our scale)
- **Background indexing**: When a user views a repo, lazily index key files (README, top-level source files) in the background. Not real-time — stale embeddings are acceptable
- **Scale assumption**: We're indexing repos the user actively browses, not all of GitHub. Hundreds to low thousands of embeddings per repo is manageable in SQLite

For Enhanced Scout: embed repo READMEs + descriptions, compare against user's starred/saved repos to find similar ones. Replaces keyword scoring with cosine similarity ranking.

### AI Features — Where They Surface

**PR Pages (`/owner/repo/pulls/[number]`):**

| Feature | Trigger | Output |
|---------|---------|--------|
| PR Summary | Button on PR detail | Generated markdown summary |
| AI Code Review | Button on diff viewer | Inline annotations in a collapsible panel below each file's diff |
| Commit Message | Button on merge box | Suggested commit message |

AI review annotations are rendered as a collapsible panel beneath each file in the existing `react-diff-view` diff viewer — not injected into the diff itself. Each annotation shows: line range, severity (info/warning/error), category (bug/style/security), and explanation. This avoids modifying the diff viewer internals.

**Issue Pages (`/owner/repo/issues`):**

| Feature | Trigger | Output |
|---------|---------|--------|
| Issue Triage | Button on issue detail | Suggested labels, priority, duplicates |
| Auto-label | Toggle in AI settings | Labels suggested on new issue view |

**Code Browser:**

| Feature | Trigger | Output |
|---------|---------|--------|
| Semantic Search | Search bar `ai:query` mode | Embedding-ranked results |
| Code Intelligence | Automatic on blob view | Symbol outline + go-to-definition |
| Dependency Analysis | Button on repo overview | SBOM + advisory report |

**Actions:**

| Feature | Trigger | Output |
|---------|---------|--------|
| Failure Analysis | Button on failed run | AI explanation from logs |

**Dashboard:**

| Feature | Trigger | Output |
|---------|---------|--------|
| Enhanced Scout | Automatic | Embedding-based recommendations |
| Activity Patterns | Dashboard widget | Bus factor, DORA metrics, anomalies |

### AI Components

Location: `src/components/ai/`

```
ai-summary-button.tsx    — Reusable "Generate Summary" trigger
ai-review-panel.tsx      — Collapsible review annotations below diff files
ai-triage-panel.tsx      — Label/priority/duplicate suggestions
ai-search-results.tsx    — Semantic search results
code-intelligence.tsx    — Symbol outline + go-to-definition
ai-failure-analysis.tsx  — CI failure explanation
ai-settings-page.tsx     — Provider config, usage stats, feature toggles
```

### AI Hooks

Location: `src/hooks/use-ai.ts`

```
useAIProvider()                     — returns AIProviderContext (provider instance + config)
useAISummary(type, content)         — generate summary (mutation)
useAIReview(diff)                   — generate code review (mutation)
useAITriage(issue)                  — triage suggestions (mutation)
useSemanticSearch(query, repo)      — embedding search (mutation)
useTokenUsage()                     — usage stats (query)
```

All AI hooks are mutation-based — fire only on user action, not auto-fetch. AI features that use streaming (PR summary, code review, failure analysis) show progressive output as chunks arrive. Non-streaming features (triage, semantic search) show a spinner until complete.

### Activity Patterns — DORA Metrics

This is a substantial sub-feature. Implementation approach:

**Data sources** (all from GitHub REST API):
- **Deployment frequency**: Count deployments from `GET /repos/{owner}/{repo}/deployments` over time
- **Lead time for changes**: Time between first commit on a PR and its deployment (PR merge timestamp → deployment timestamp)
- **Mean time to recovery (MTTR)**: Time between a failed deployment and the next successful one
- **Change failure rate**: Ratio of failed deployments to total deployments

**Implementation**:
- New API route: `src/app/api/github/analytics/route.ts` — fetches deployment + PR data and computes metrics server-side
- Results are cached aggressively (1hr TTL) since historical data doesn't change
- Dashboard widget shows sparkline charts for each metric over the last 30/90 days
- Bus factor: computed from commit author distribution (top N authors' share of total commits)
- Anomaly detection: simple statistical outlier detection (>2 std deviations from rolling average)

## Build Order

### Phase 3A — Foundations
1. AI provider abstraction + adapters
2. AI settings DB schema (Prisma migration) + API route
3. AI settings page
4. Token usage tracker

### Phase 3B — Actions/CI-CD
1. Actions API routes (13 routes)
2. TanStack Query hooks
3. Actions tab in viewer layout
4. Workflow list + run list pages
5. Run detail + job detail + log viewer
6. Dispatch dialog + re-run
7. Secrets/variables/environments/runners pages
8. Smart polling

### Phase 3C — AI Layer
1. Code intelligence (tree-sitter, symbol outline, go-to-definition)
2. PR summary + AI code review
3. AI commit message generation
4. Issue triage
5. Semantic search + embedding infrastructure
6. CI failure analysis
7. Enhanced Scout (embeddings)
8. Activity pattern analysis (DORA metrics — deployment frequency, lead time, MTTR, change failure rate, bus factor, anomaly detection)
9. Dependency security analysis

## New Dependencies

| Package | Purpose |
|---------|---------|
| `libsodium-wrappers` | Secrets encryption for GitHub Actions |
| `yaml` | Parse workflow YAML for dispatch inputs |
| `ansi-to-html` | Render ANSI color codes in log viewer |
| `web-tree-sitter` | Client-side code parsing for symbol extraction |
| `@anthropic-ai/sdk` | Claude API adapter |
| `openai` | OpenAI-compatible adapter (covers OpenAI, OpenRouter, Ollama) |

## Constraints

- GitHub API rate limits: 5,000 REST/hr, 5,000 GraphQL pts/hr
- No real-time Actions log streaming — must poll
- Code intelligence is best-effort exact-name matching, not LSP
- Tree-sitter grammars are ~200KB-1MB each, loaded lazily
- AI token costs depend on provider — usage tracking is essential
- Secrets encryption is server-side only — plaintext never stored
- Embedding storage in SQLite is adequate for per-user browsing scale, not for indexing all of GitHub
- `AI_ENCRYPTION_KEY` env var required for AI features to function
