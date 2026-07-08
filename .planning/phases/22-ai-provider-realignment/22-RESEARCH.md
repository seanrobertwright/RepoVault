# Phase 22: AI Provider Realignment - Research

**Researched:** 2026-07-08
**Domain:** AI provider abstraction / ToS-clean credential handling (Next.js + FastAPI sidecar, OpenAI-compatible adapters)
**Confidence:** HIGH (findings verified directly against current code this session)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-00a:** OpenRouter + Local AI are first-class options built on the existing `openai-compat` adapter — **no new adapter code** (`openai-compat.ts:14` already accepts `baseURL` + key). Default endpoints: OpenRouter `https://openrouter.ai/api/v1`, Local AI/Ollama `http://localhost:11434/v1`.
- **D-00b:** Dual-mode: CLI providers for local use; API-key / OpenRouter / Local AI for remote.
- **D-00c:** `github-copilot` → "GitHub Models" is a **display-only** relabel. The persisted provider **id stays `github-copilot`** (no DB migration). It already targets the GitHub Models Azure endpoint, so the label is corrected to reality (PROV-05).
- **D-01 (PROV-03):** **Gate `codex-cli` to the real-API-key path only.** Remove the subscription-OAuth refresh path (`codex-cli.ts:40-107`, `oauth2.openai.com/token`, hardcoded `client_id`). Authenticate only from `OPENAI_API_KEY` (env) or the `OPENAI_API_KEY` field in `~/.codex/auth.json` — never the `tokens.access_token` OAuth path. Relabel/message to make clear it requires a real OpenAI API key.
- **D-02 (PROV-04):** **Move the `claude-agent-sdk` KB scripts out of the product repo.** `scripts/query.py`, `compile.py`, `lint.py`, `flush.py` are standalone personal KB tooling with no import path into `src/`. Relocate them (separate location and/or gitignore); RepoVault ships **zero** `claude-agent-sdk` usage. The user's private auth choice for that tooling is out of RepoVault's scope.
- **D-03:** **gemini-cli ToS posture — research-flag + local-only.** Researcher MUST confirm whether the python agent shells to the official `gemini` binary or replays the token. Regardless, keep `gemini-cli` as a local-only CLI provider (hidden in remote mode per D-04). **→ RESOLVED below: it shells to the official binary (ToS-clean). Keep as-is, local-only.**
- **D-04:** **Explicit deployment-mode env flag** (e.g. `DEPLOYMENT_MODE=remote`, default `local` for backward-compat). In remote mode the dropdown lists only non-CLI providers (Anthropic-key, `openai-compat`, OpenRouter, Local AI); CLI providers (`claude-cli`, `codex-cli`, `gemini-cli`, `github-copilot`) are **hidden**, not shown-disabled.
- **D-05:** **Introduce a lightweight provider registry** — a single provider-descriptor list (fields: `id`, `label`, `defaultEndpoint`, `defaultModel`, `authType`, `isCliProvider`, `availableInRemote`) that the factory, Settings dropdown, label maps, and `isConfigured` all read from. Collapses the ~6-spot duplication. "Lightweight," not an over-engineered plugin system.

### Claude's Discretion
- **Endpoint field exposure:** currently gated to `openai-compat` only (`ai-settings-page.tsx:149`). Expose the endpoint field for OpenRouter + Local AI too, prefilled with the registry default but editable.
- **Model handling for OpenRouter / Local AI:** free-text model entry with a sensible placeholder/default from the registry (both have large/variable catalogs — no fixed enum). Exact default model strings are the planner's/researcher's call.
- **Registry shape/location** and how much of `isConfigured`/factory to route through it — keep it "lightweight."
- **Exact env flag name and default** (`DEPLOYMENT_MODE` vs similar) and where it's read — as long as it defaults to preserving current local behavior.

### Deferred Ideas (OUT OF SCOPE)
- Rename the persisted `github-copilot` provider id to `github-models` (would require a DB migration of `AISettings.provider`). Deferred — display-only relabel chosen (D-00c).
- Final gemini-cli disposition beyond "keep local-only" — resolved by this research; no removal needed.
- A full provider "plugin" system (dynamic registration, richer per-provider capability flags). The registry here is intentionally lightweight.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PROV-01 | OpenRouter as a first-class provider option (default `https://openrouter.ai/api/v1`, model handling), built on `openai-compat` | Registry entry + default endpoint/model; `openai-compat.ts` already supports `baseURL`. OpenRouter needs a **real** API key (existing factory gate at `provider-factory.ts:34` is correct for it). Optional `HTTP-Referer`/`X-Title` headers are NOT required. |
| PROV-02 | Local AI (Ollama/LM Studio) as first-class (default `http://localhost:11434/v1`) | Registry entry + default endpoint/model. **Gotcha:** Ollama's OpenAI-compat endpoint needs a *dummy* API key (`"ollama"`), but the factory returns `null` when `apiKey` is empty — registry must inject a placeholder key for keyless local providers (see Pitfall 1). |
| PROV-03 | `codex-cli` made honest about the ChatGPT-subscription limitation | D-01: strip the OAuth-token→`api.openai.com/v1` replay (`codex-cli.ts:18,40-113,126-134`); keep only `OPENAI_API_KEY` (env or `auth.json`); relabel messaging. |
| PROV-04 | `scripts/*.py` `claude-agent-sdk` usage removed/isolated/migrated | D-02: 4 scripts import `claude_agent_sdk`; **verified zero import path into `src/`** (grep, 0 matches). Relocate + gitignore. |
| PROV-05 | `github-copilot` relabeled "GitHub Models" in UI | D-00c: display-only relabel across `PROVIDERS`, `PROVIDER_LABELS`, `PROVIDER_SHORT`, `CLI_MAP`. Persisted id stays `github-copilot`. |

</phase_requirements>

## Summary

This phase is a **provider-abstraction refactor plus ToS cleanup**, not a feature build. It ships zero new runtime dependencies: OpenRouter and Local AI ride the existing `openai-compat` adapter (which is just the `openai` SDK with a custom `baseURL`), so PROV-01/02 are *configuration and UX*, not plumbing. The center of gravity is D-05's lightweight provider registry — a single static descriptor list that eliminates the ~6 hardcoded provider tables currently scattered across the factory, two settings components, and two status/label maps. Every other decision (the remote-mode gate D-04, the GitHub Models relabel D-00c, the two new providers D-00a) falls out cleanly once that registry exists and each consumer reads from it.

The ToS work splits into three independent, verifiable edits. `codex-cli` (D-01/PROV-03) currently reads `~/.codex/auth.json`, extracts a ChatGPT-subscription OAuth `access_token`, refreshes it against `oauth2.openai.com/token` with a hardcoded `client_id`, and sends it to `api.openai.com/v1` — the exact token-replay pattern Anthropic banned, and one that 401s anyway because ChatGPT subscriptions don't include API access. The fix deletes that path and keeps only the real-`OPENAI_API_KEY` branch. `scripts/*.py` (D-02/PROV-04) are standalone KB tooling importing `claude_agent_sdk`; **grep confirms no `src/` file imports them**, so relocating + gitignoring them removes all `claude-agent-sdk` usage from the shipped product without touching the app. The GitHub Models relabel (PROV-05) is a pure string change in the label maps.

**D-03 is resolved.** `gemini-cli.ts` proxies to the python agent's `/api/gemini/chat`, and that handler (`python-agent/main.py:490-540`) **shells out to the official `gemini` binary** (`gemini -p <prompt> -m <model> --sandbox false`, lines 508-516). It does **not** replay the OAuth token to a Google endpoint — the token stays inside the official CLI, exactly the ToS-clean posture of `claude -p`. RepoVault only ever *reads* `~/.gemini/oauth_creds.json` for a boolean status check (`main.py:371-376`), never for completions. So gemini-cli is in the same clean class as claude-cli, **not** the grey class as codex. Disposition: **keep unchanged, local-only, hidden in remote mode** (D-04). No removal, no relabel needed.

**Primary recommendation:** Build `src/lib/ai/provider-registry.ts` as a single static descriptor array first; refactor the factory, `isConfigured`, and all four UI label maps to consume it; then layer the two new providers (D-00a), the codex gate (D-01), the relabel (D-00c), and the remote-mode filter (D-04) on top. Do the `scripts/*.py` relocation (D-02) as a fully independent, parallelizable edit.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Provider descriptor list (registry) | Shared lib (`src/lib/ai/`) | — | Static data readable from both server (factory) and client (dropdown); single source of truth per D-05 |
| Deployment-mode gating (D-04) | API / Backend (server env read) | Shared registry (filter fn) | `DEPLOYMENT_MODE` is a server secret; must NOT be exposed to the client. Server computes the visible list |
| Provider construction (factory) | API / Backend | Shared registry | `createAIProvider` runs server-side; reads endpoint/authType from registry |
| Credential storage + encryption | Database (`AISettings`) | Backend (`encryption.ts`) | Keys encrypted at rest via `AI_ENCRYPTION_KEY`; unchanged, reused by new providers |
| Provider selection UI + endpoint field | Frontend (client component) | API (fetches available list) | `ai-settings-page.tsx` renders whatever the server-filtered registry allows |
| CLI subprocess execution (claude/gemini/gh) | Python agent / Node backend | — | `claude -p`, `gemini -p`, `gh auth token` all shell out server-side; never in browser |
| codex OAuth-replay removal | Backend provider module | — | `codex-cli.ts` is a server-only module; the token path is pure backend logic |
| KB scripts relocation | Out of app entirely | — | `scripts/*.py` are standalone; no tier owns them once relocated |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `openai` (Node SDK) | already installed (in use) | Powers `openai-compat.ts`, `codex-cli.ts`, `github-copilot.ts`; drives OpenRouter + Local AI via `baseURL` | OpenAI Chat Completions is the de-facto compat contract; OpenRouter and Ollama both implement it `[CITED: docs.ollama.com/api/openai-compatibility]` `[CITED: openrouter.ai/docs/quickstart]` |
| `@langfuse/openai` | already installed | `observeOpenAI()` tracing wrapper used across providers | Existing observability; new providers inherit it free via `openai-compat` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `zod` (or existing validation) | verify presence | Validate `endpointUrl` (URL shape, scheme) before persisting | SSRF/misconfig guard on the newly-exposed endpoint field (see Security Domain) |

**No new packages are installed in this phase.** OpenRouter and Local AI reuse `createOpenAICompatProvider(apiKey, model, baseURL?)` verbatim. `[VERIFIED: codebase grep — openai-compat.ts:14]`

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Reusing `openai-compat` for OpenRouter/Local | Dedicated `openrouter.ts` / `ollama.ts` adapters | Rejected by D-00a — pure duplication; the only differences (endpoint, default model, key policy) belong in the registry, not new adapter code |
| Rich plugin system | Static descriptor array | Rejected by D-05 — over-engineered for ~7 providers; deferred |

**Installation:** none.

**Version verification (Node ecosystem):**
```bash
npm view openai version          # confirm installed major matches lockfile
npm ls openai @langfuse/openai   # confirm both resolve
```

## Package Legitimacy Audit

> This phase installs **no external packages**. It reuses `openai` and `@langfuse/openai`, both already present and in active use across `src/lib/ai/providers/`.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `openai` | npm | mature | very high | github.com/openai/openai-node | OK | Already installed — no change |
| `@langfuse/openai` | npm | established | high | github.com/langfuse/langfuse | OK | Already installed — no change |

**Packages removed due to SLOP verdict:** none.
**Packages flagged as suspicious (SUS):** none.
**Note:** The `scripts/*.py` `claude-agent-sdk` (PyPI) is being *removed from the shipped repo* (D-02), not evaluated for install. No Python dependency changes land in `src/`.

## Architecture Patterns

### System Architecture Diagram

```
                          ┌─────────────────────────────────────────────┐
                          │  DEPLOYMENT_MODE env  (server-only secret)   │
                          └───────────────────────┬─────────────────────┘
                                                  │ read server-side
                                                  ▼
  Browser (Settings UI)          Next.js server / API route        provider-registry.ts (shared static)
  ─────────────────────          ─────────────────────────         ────────────────────────────────────
  select Provider ──────GET────► filterProvidersForMode(mode) ◄──── PROVIDER_REGISTRY[]  (descriptors)
  render dropdown ◄──list──────  returns visible descriptors             │ id,label,defaultEndpoint,
  render endpoint field                                                  │ defaultModel,authType,
  (editable, prefilled)                                                  │ isCliProvider,availableInRemote,
        │                                                                │ requiresApiKey,placeholderKey
        │ Save {provider,model,endpointUrl,apiKey}                       │
        ▼                                                                ▼
  updateAISettings ──encrypt(apiKey)──► AISettings (id=1 row, SQLite)   createAIProvider(config)
                                                                         reads descriptor →
                                                                         ┌─ apiKey providers → openai-compat / anthropic
  Chat request ──────────────────────────────────────────────────────► ├─ openrouter/local → openai-compat(key||placeholder, baseURL)
                                                                         ├─ codex-cli → OPENAI_API_KEY only (OAuth path DELETED)
                                                                         └─ cli providers → shell out via Python agent
                                                                                              │
                                          Python agent (127.0.0.1, X-Agent-Token)  ◄──────────┘
                                          claude -p / gemini -p / gh auth token  (official binaries, ToS-clean)
```

### Recommended Project Structure
```
src/lib/ai/
├── provider-registry.ts     # NEW — single descriptor array + filterProvidersForMode() + helpers
├── provider-factory.ts      # REFACTOR — switch reads registry (endpoint, authType, placeholder key)
├── ai-settings.ts           # REFACTOR — isConfigured derives from registry authType, not hardcoded ids
├── types.ts                 # AIProviderType union stays; registry is the authoritative descriptor
└── providers/
    ├── openai-compat.ts      # UNCHANGED (already supports baseURL) — used by openrouter + local + github-models
    ├── codex-cli.ts          # EDIT — delete OAuth refresh/replay path; keep OPENAI_API_KEY only
    ├── gemini-cli.ts         # UNCHANGED (ToS-clean, shells official binary)
    ├── claude-cli.ts         # UNCHANGED
    └── github-copilot.ts     # UNCHANGED (relabel is display-only, in UI maps)
src/components/ai/ai-settings-page.tsx        # REFACTOR — PROVIDERS/PROVIDER_MODELS/CLI_PROVIDERS/CLI_MAP → registry
src/app/(dashboard)/settings/settings-client.tsx  # REFACTOR — PROVIDER_LABELS → registry
src/components/layout/ai-status-indicator.tsx      # REFACTOR — PROVIDER_SHORT → registry
scripts/{query,compile,lint,flush}.py         # RELOCATE out of repo + gitignore (D-02)
```

### Pattern 1: Single static provider registry (D-05)
**What:** One array of descriptors; every consumer reads from it. Recommended shape:
```typescript
// Source: derived from CONTEXT.md D-05 fields + verified consumers
export interface ProviderDescriptor {
  id: AIProviderType;                 // persisted value; stays "github-copilot" per D-00c
  label: string;                      // full dropdown label
  shortLabel: string;                 // AIStatusIndicator PROVIDER_SHORT
  defaultEndpoint?: string;           // OpenRouter/Local prefill; undefined for fixed-endpoint providers
  defaultModel: string;
  models?: string[];                  // enum for fixed catalogs; undefined => free-text entry
  authType: "apiKey" | "cli" | "none";
  isCliProvider: boolean;             // drives CLIStatusPanel + factory short-circuit
  availableInRemote: boolean;         // D-04 gate
  requiresApiKey: boolean;            // drives factory null-gate + isConfigured
  placeholderKey?: string;            // e.g. "ollama" for keyless local providers (Pitfall 1)
  endpointEditable: boolean;          // D-discretion: true for openai-compat, openrouter, local
  cliDescription?: string;            // replaces CLI_MAP description
  cliEnvVar?: string;                 // replaces CLI_MAP envVar
}
```
**When to use:** as the sole source for the factory switch, `isConfigured`, and the four UI maps.

### Pattern 2: Server-side deployment-mode filtering (D-04)
**What:** `DEPLOYMENT_MODE` is read **only server-side**; the settings page fetches an already-filtered list.
```typescript
// Registry (shared, no env read)
export function filterProvidersForMode(mode: "local" | "remote"): ProviderDescriptor[] {
  return PROVIDER_REGISTRY.filter(p => mode === "local" || p.availableInRemote);
}
// Server (API route or server action)
const mode = process.env.DEPLOYMENT_MODE === "remote" ? "remote" : "local"; // default local
return filterProvidersForMode(mode);
```
**Why:** Reading `DEPLOYMENT_MODE` client-side would require `NEXT_PUBLIC_`, leaking deployment posture to the browser — avoidable. Extend the existing AI-settings GET response (consumed by `useAISettings`) with `availableProviders`, or add a small `/api/ai/providers` route. Keep the mode a server secret. `[VERIFIED: code — ai-settings-page.tsx hardcodes PROVIDERS client-side today]`

### Pattern 3: Placeholder key for keyless local providers (PROV-02)
**What:** `provider-factory.ts:34` returns `null` when `config.apiKey` is empty. Ollama needs a *dummy* key. Route Local AI through `openai-compat` with `config.apiKey || descriptor.placeholderKey`.
```typescript
// Source: docs.ollama.com — "Required by the SDK but ignored by Ollama"
case "openai-compat": // and the new local/openrouter ids
  return createOpenAICompatProvider(
    config.apiKey || descriptor.placeholderKey || "",
    config.model,
    config.endpointUrl || descriptor.defaultEndpoint,
  );
```

### Anti-Patterns to Avoid
- **New adapter files for OpenRouter/Local** — violates D-00a. They are `openai-compat` + a registry row.
- **Renaming the `github-copilot` id** — violates D-00c; would need a DB migration (deferred).
- **Reading `DEPLOYMENT_MODE` in a client component** — leaks posture; do it server-side.
- **Leaving the codex OAuth refresh "just in case"** — D-01 requires deleting it entirely (`OPENAI_TOKEN_URL`, `refreshCodexToken`, `isTokenExpired`, the `tokens.access_token` branch of `getCodexAccessToken`, and `isCodexCLIAvailable`'s `tokens.access_token` check).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| OpenRouter/Ollama chat calls | Custom fetch client | Existing `openai-compat` (`openai` SDK + `baseURL`) | Both are OpenAI-compatible; SDK handles streaming, tool-calls, usage `[CITED: openrouter.ai/docs/quickstart]` |
| API-key encryption at rest | New crypto | Existing `encryption.ts` (`AI_ENCRYPTION_KEY`) | Already used for all keys; new providers reuse unchanged `[VERIFIED: ai-settings.ts:2,25-31,65-69]` |
| CLI auth/login flows | New OAuth code | Official binaries via Python agent (`claude -p`, `gemini -p`, `gh`) | Already implemented and ToS-clean; do not add token-replay `[VERIFIED: python-agent/main.py, claude-cli.ts:20]` |
| Provider identity in N places | Another hardcoded map | The D-05 registry | Eliminates the drift the scout flagged across 6 spots |

**Key insight:** The entire ToS problem in this codebase comes from *hand-rolling credential handling that a vendor CLI already does correctly*. codex-cli hand-rolls an OAuth refresh (banned pattern, 401s anyway); the clean providers (claude-cli, gemini-cli, github-copilot) just shell to the official binary or use a real key. The fix is to *stop hand-rolling* and lean on the official paths.

## Runtime State Inventory

> This phase relabels a provider, adds providers, isolates scripts, and adds an env flag. Runtime-state audit below.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `AISettings` single row (id=1) holds `provider` (may be `github-copilot`), `apiKey` (encrypted), `model`, `endpointUrl`. **No migration** — the `github-copilot` id is preserved (D-00c); OpenRouter/Local write new `provider` values (`openrouter`/`local` or reuse `openai-compat`+endpoint — planner decides the id) on next save. | Code-only. If new provider **ids** are added to the `AIProviderType` union, no schema change needed (`provider` is a free `String @default("none")` — `schema.prisma:334`). |
| Live service config | None. No external dashboard/UI stores these provider strings. Provider config lives entirely in the local `AISettings` row. | None — verified: only `AISettings` and env vars hold provider state. |
| OS-registered state | None. No OS task/service embeds a provider name. | None. |
| Secrets / env vars | Reads today: `OPENAI_API_KEY`, `PYTHON_AGENT_URL`, `PYTHON_AGENT_TOKEN`, `AI_ENCRYPTION_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GH_TOKEN`, `CLAUDE_OAUTH_CREDENTIALS`. **NEW:** `DEPLOYMENT_MODE` (D-04, default `local`). codex OAuth removal means `~/.codex/auth.json` `tokens.access_token` is no longer read (only its `OPENAI_API_KEY` field + env). | Add `DEPLOYMENT_MODE` to `.env.example` + `docs/deployment-remote.md`. Document that remote deploys must supply a real `OPENAI_API_KEY`/OpenRouter key. |
| Build artifacts / installed pkgs | `scripts/*.py` relocation: the scripts import local `config`/`utils` siblings and `claude_agent_sdk` (PyPI). **`.next/standalone/Claude Code ToS.md` is a stale build copy** of the ToS doc — informational only. | Relocate all four scripts + their `config.py`/`utils.py` siblings together (they import each other); add a `.gitignore` entry. Confirm nothing in `python-agent/` or `src/` imports them (verified: 0 matches). |

**The canonical question — after every file is updated, what runtime state still references the old strings?** Only the persisted `AISettings.provider` value, which is *intentionally* preserved for `github-copilot` (D-00c). Everything else is code + env. No data migration required.

## Common Pitfalls

### Pitfall 1: Local AI blocked by the empty-key factory gate
**What goes wrong:** User selects "Local AI," leaves the API-key field blank (Ollama doesn't need one), saves — and `createAIProvider` returns `null` at `provider-factory.ts:34` (`if (!config.apiKey) return null`), so chat silently does nothing.
**Why it happens:** The OpenAI SDK *requires* a non-empty `apiKey` string even though Ollama ignores it `[CITED: docs.ollama.com/api/openai-compatibility]`.
**How to avoid:** Give the Local descriptor `requiresApiKey: false` + `placeholderKey: "ollama"`; in the factory, pass `config.apiKey || descriptor.placeholderKey`. Do **not** apply the empty-key null-gate to keyless providers.
**Warning signs:** "AI not configured" or a no-op chat when a valid local Ollama is running.

### Pitfall 2: Deleting only *part* of the codex OAuth path
**What goes wrong:** Removing `refreshCodexToken` but leaving the `tokens.access_token` branch in `getCodexAccessToken` (or in `isCodexCLIAvailable`) — provider still replays the subscription token.
**Why it happens:** The OAuth logic spans four functions: `OPENAI_TOKEN_URL` const (:18), `refreshCodexToken` (:40-74), `isTokenExpired` (:76-85), and the `tokens.access_token` branches in `getCodexAccessToken` (:100-106) and `isCodexCLIAvailable` (:112).
**How to avoid:** Reduce `getCodexAccessToken` to: `process.env.OPENAI_API_KEY ?? auth?.OPENAI_API_KEY ?? null`. Reduce availability to `!!(env OPENAI_API_KEY || auth.OPENAI_API_KEY)`. Delete the token URL, refresh, and expiry helpers. Verify with grep that `oauth2.openai.com`, `access_token`, and the hardcoded `client_id` no longer appear in `codex-cli.ts`.
**Warning signs:** Any remaining reference to `tokens`, `access_token`, `refresh_token`, or `oauth2.openai.com` in the file.

### Pitfall 3: Gating the CLI relabel/removal on the wrong provider
**What goes wrong:** Treating gemini-cli like codex-cli (removing it or forcing an API key) based on the CONTEXT.md suspicion.
**Why it happens:** The memory `ai-provider-tos-strategy` flagged gemini as "UNCONFIRMED — may replay token." Research disproves it.
**How to avoid:** gemini-cli shells the official binary (`main.py:508-516`) — it is ToS-clean like claude-cli. Keep it unchanged; only hide it in remote mode via `availableInRemote: false`. **Do not remove or relabel it.**
**Warning signs:** A plan task that edits `gemini-cli.ts` chat logic or the `/api/gemini/chat` handler — there should be none.

### Pitfall 4: Registry consumers left un-refactored (partial migration)
**What goes wrong:** Registry added, factory reads it, but `ai-settings-page.tsx` still uses its hardcoded `PROVIDERS`/`PROVIDER_MODELS` — the new providers never appear in the dropdown, or appear inconsistently labeled vs the status indicator.
**Why it happens:** Provider identity is duplicated in **six** verified spots: `types.ts:65` union, `provider-factory.ts:16-49` switch, `ai-settings-page.tsx:6` PROVIDERS, `:16` PROVIDER_MODELS, `:26` CLI_PROVIDERS, `:273` CLI_MAP, `settings-client.tsx:94` PROVIDER_LABELS, `ai-status-indicator.tsx:17` PROVIDER_SHORT, and `ai-settings.ts:39` isConfigured.
**How to avoid:** Make refactoring *all* consumers an explicit, checklisted task. Grep for each map name after the change to confirm none survive as an independent literal.
**Warning signs:** New provider shows in the dropdown but the status pill says nothing, or vice versa.

### Pitfall 5: Exposing the endpoint field without validation (SSRF surface)
**What goes wrong:** The endpoint field, now shown for OpenRouter/Local, accepts arbitrary URLs the server will then fetch — a request-forgery vector.
**Why it happens:** `endpointUrl` is user-supplied and the server-side `openai-compat` client makes outbound calls to it.
**How to avoid:** Validate scheme (`https:` for remote; allow `http://localhost`/`127.0.0.1` for Local). Single-user posture lowers severity, but validate before persist. See Security Domain.
**Warning signs:** endpointUrl saved without any URL parse/scheme check.

## Code Examples

### Codex-cli after the OAuth removal (D-01/PROV-03)
```typescript
// Source: derived from codex-cli.ts current structure, OAuth path deleted
const AUTH_FILE = join(homedir(), ".codex", "auth.json");
// DELETE: OPENAI_TOKEN_URL, refreshCodexToken, isTokenExpired, CodexAuth.tokens usage

async function getCodexApiKey(): Promise<string | null> {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  const auth = await readCodexAuth();
  return auth?.OPENAI_API_KEY ?? null;   // real API key ONLY — never tokens.access_token
}

export async function isCodexCLIAvailable(): Promise<boolean> {
  if (process.env.OPENAI_API_KEY) return true;
  const auth = await readCodexAuth();
  return !!auth?.OPENAI_API_KEY;         // no tokens.access_token fallback
}
// createClient stays on baseURL "https://api.openai.com/v1"; getFreshClient throws a
// clear "Codex requires a real OPENAI_API_KEY (ChatGPT subscription tokens are not supported)".
```

### Ollama / OpenRouter via the unchanged adapter (PROV-01/02)
```typescript
// Source: openai-compat.ts:14 (unchanged) + docs.ollama.com + openrouter.ai/docs
// OpenRouter (real key required):
createOpenAICompatProvider(apiKey, "openai/gpt-4o-mini", "https://openrouter.ai/api/v1");
// Local AI / Ollama (dummy key; endpoint editable):
createOpenAICompatProvider("ollama", "llama3.1", "http://localhost:11434/v1");
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Reuse Claude Code OAuth token in third-party apps | Banned; use API key or `claude -p` only | Anthropic enforcement 2026-01-09 | Basis for PROV-04; `claude-agent-sdk` + `~/.claude/.credentials.json` is a ToS violation `[CITED: Claude Code ToS.md; code.claude.com/docs/en/legal-and-compliance]` |
| ChatGPT-subscription OAuth → `api.openai.com/v1` | Separate products; API needs its own key | ongoing | codex-cli's OAuth path is grey **and** non-functional (subscription token 401s) — basis for PROV-03 `[CITED: memory ai-provider-tos-strategy]` |
| Per-provider hardcoded config maps | Single descriptor registry | this phase | Removes 6-spot drift (D-05) |

**Deprecated/outdated:**
- codex-cli OAuth refresh/replay path — remove entirely (D-01).
- `claude_agent_sdk` in `scripts/*.py` — remove from shipped repo (D-02).
- CLI_MAP codex description "Uses OAuth credentials or API key" — must change to real-key-only messaging.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | OpenRouter sensible default model `openai/gpt-4o-mini` | PROV-01 / Code Examples | Low — free-text editable; slug format `provider/model` is the load-bearing fact `[CITED: openrouter.ai/docs]`, the specific slug is a placeholder |
| A2 | Local AI default model `llama3.1` | PROV-02 / Code Examples | Low — depends on what the user has `ollama pull`ed; wrong default just needs one edit in the field |
| A3 | Env flag `DEPLOYMENT_MODE`, default `local` | D-04 | Low — name is explicitly the planner's discretion; only the default-preserves-local behavior is required |
| A4 | New provider ids modeled as new `AIProviderType` members (e.g. `openrouter`, `local`) vs. reusing `openai-compat`+endpoint | Registry | Medium — affects the factory switch and persisted `provider` values; planner should pick one and stay consistent. No schema impact either way (`provider` is a free string) |

## Open Questions

1. **New provider ids vs. reuse of `openai-compat`**
   - What we know: `openai-compat` already works for any endpoint; adding distinct `openrouter`/`local` ids gives clean labels, default endpoints, and per-id key policy (OpenRouter=real key, Local=placeholder).
   - What's unclear: whether the planner prefers distinct ids (cleaner UX, tiny union growth) or a single `openai-compat` with preset buttons.
   - Recommendation: **distinct ids** (`openrouter`, `local`) — makes D-04's `availableInRemote` and the placeholder-key policy fall out per-descriptor; no DB migration needed (free-string `provider`).

2. **Where the deployment-mode filter is surfaced to the client**
   - What we know: `DEPLOYMENT_MODE` must stay server-side; the settings page currently hardcodes the list.
   - What's unclear: extend the existing AI-settings GET payload with `availableProviders`, or add a dedicated `/api/ai/providers` route.
   - Recommendation: extend the existing settings response (fewer moving parts); the client renders exactly what it receives.

3. **CLI status panel for the two new providers**
   - What we know: OpenRouter/Local are API-key (or keyless) providers, not CLI providers — they should render the endpoint + key fields, not the `CLIStatusPanel`.
   - Recommendation: drive panel choice off `isCliProvider` from the registry, not a hardcoded set.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| `openai` (Node SDK) | OpenRouter/Local/codex/github-models | ✓ (in lockfile) | verify `npm view openai version` | — |
| Ollama runtime | Local AI *at chat time* (user's machine) | user-supplied | — | Provider is optional; only used when selected + running on `:11434` |
| OpenRouter account/key | OpenRouter *at chat time* | user-supplied | — | Optional; user enters their own key |
| Python agent (`:8008`) | gemini-cli / codex login / gh (existing) | ✓ (existing sidecar) | — | Unchanged by this phase |

**Missing dependencies with no fallback:** none — every provider is user-opt-in at runtime.
**Note:** OpenRouter/Ollama availability is a *runtime user concern*, not a build/plan blocker. The phase only needs `openai` (already present).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (existing; `provider-factory.test.ts` present) |
| Config file | vitest config in repo (existing; note `fileParallelism=false` for libsql per STATE.md) |
| Quick run command | `npx vitest run src/lib/ai/__tests__/provider-factory.test.ts` |
| Full suite command | `npx vitest run` (currently 290/290 green per STATE.md) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PROV-01 | Factory returns a provider for OpenRouter (real key + default endpoint) | unit | `npx vitest run src/lib/ai/__tests__/provider-factory.test.ts` | ✅ extend existing |
| PROV-02 | Factory returns a provider for Local AI **with blank key** (placeholder applied) | unit | same file | ✅ extend (new case — guards Pitfall 1) |
| PROV-03 | codex-cli returns provider only with real `OPENAI_API_KEY`; no `oauth2.openai.com`/`access_token` refs remain | unit + grep | new `codex-cli.test.ts` + `grep -n "oauth2.openai.com\|access_token\|refresh_token" src/lib/ai/providers/codex-cli.ts` (expect 0) | ❌ Wave 0 |
| PROV-04 | No `claude_agent_sdk` import remains in shipped repo | grep gate | `grep -rn "claude_agent_sdk\|claude-agent-sdk" scripts/ src/ python-agent/` (expect 0 after relocation) | ❌ Wave 0 |
| PROV-05 | Every UI label map renders "GitHub Models" for id `github-copilot`; registry has no orphan label | unit | new `provider-registry.test.ts` asserting label/shortLabel + `availableInRemote` per id | ❌ Wave 0 |
| D-04 | `filterProvidersForMode("remote")` excludes all `isCliProvider` descriptors; `("local")` includes all | unit | `provider-registry.test.ts` | ❌ Wave 0 |
| D-05 | Registry is the single source: factory/isConfigured/labels derive from it | unit | `provider-registry.test.ts` + extended factory test | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run src/lib/ai/__tests__/` + the relevant grep gate.
- **Per wave merge:** `npx vitest run` (full suite).
- **Phase gate:** full suite green + PROV-03/04 grep gates return 0 before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `src/lib/ai/__tests__/provider-registry.test.ts` — covers PROV-05, D-04, D-05 (label maps, remote filter, single-source).
- [ ] `src/lib/ai/providers/__tests__/codex-cli.test.ts` — covers PROV-03 (real-key-only; OAuth path gone).
- [ ] Extend `provider-factory.test.ts` — OpenRouter (key path) + Local AI (blank-key placeholder path).
- [ ] Grep-gate steps wired into the plan for PROV-03 and PROV-04 (assert 0 matches).

## Security Domain

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Remove ToS-violating token replay (codex OAuth); rely on real API keys / official CLI binaries. Settings routes already behind `requireAuth`. |
| V3 Session Management | no | No session changes in this phase. |
| V4 Access Control | yes | AI settings routes require auth (existing); D-04 hides CLI providers in remote mode (defense-in-depth, not the primary control). |
| V5 Input Validation | yes | Validate the newly-exposed `endpointUrl` (URL parse + scheme allowlist) — SSRF surface. |
| V6 Cryptography | yes | API keys encrypted at rest via existing `encryption.ts` + `AI_ENCRYPTION_KEY`. **Never hand-roll** — reuse unchanged. |

### Known Threat Patterns for this stack
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| ChatGPT-subscription OAuth token replay (codex) | Spoofing / Repudiation | Delete the replay path; require a real `OPENAI_API_KEY` (PROV-03) |
| `claude-agent-sdk` OAuth reuse (scripts) | Repudiation / ToS breach | Remove from shipped repo (PROV-04) |
| SSRF via user-controlled `endpointUrl` | Tampering / Info disclosure | Parse + scheme-allowlist (`https:` remote; `http://localhost`/`127.0.0.1` local) before persist/use |
| Secret exposure of `DEPLOYMENT_MODE` / keys | Information disclosure | Keep `DEPLOYMENT_MODE` server-side (no `NEXT_PUBLIC_`); keys stay encrypted, never returned raw to client |
| API keys logged/traced | Information disclosure | `observeOpenAI` traces requests — confirm keys/headers aren't captured in Langfuse payloads |

## Sources

### Primary (HIGH confidence — verified in code this session)
- `src/lib/ai/providers/gemini-cli.ts`, `python-agent/main.py:368-540` — D-03 resolution: `/api/gemini/chat` shells `gemini -p` (official binary), token only status-checked.
- `src/lib/ai/providers/codex-cli.ts:18,40-134` — OAuth replay/refresh path to remove (PROV-03).
- `src/lib/ai/providers/openai-compat.ts:14-21` — `baseURL` support (PROV-01/02 need no adapter change).
- `src/lib/ai/providers/github-copilot.ts:8,22` — already GitHub Models endpoint via openai-compat (PROV-05 display-only).
- `src/lib/ai/provider-factory.ts:16-49`, `ai-settings.ts:39-45`, `types.ts:65-79` — factory/isConfigured/union (D-05 consumers).
- `src/components/ai/ai-settings-page.tsx:6-26,148-162,273-297`, `settings-client.tsx:94-102`, `ai-status-indicator.tsx:17-24` — the six duplicated maps.
- `prisma/schema.prisma:332-340` — `AISettings` free-string `provider` (no migration needed).
- `scripts/{query,compile,lint,flush}.py:27/40/77/150` — `claude_agent_sdk` imports; grep confirms 0 imports into `src/`.
- `Claude Code ToS.md` — Anthropic OAuth-reuse ban (basis for PROV-04).
- `.planning/config.json` — nyquist_validation on; security enforcement (absent) → enabled.

### Secondary (MEDIUM confidence — official docs, web)
- Ollama OpenAI compatibility — `/v1` endpoint + dummy key `"ollama"`: https://docs.ollama.com/api/openai-compatibility
- OpenRouter quickstart — `baseURL https://openrouter.ai/api/v1`, optional `HTTP-Referer`/`X-Title`, `provider/model` slugs: https://openrouter.ai/docs/quickstart
- Anthropic legal/compliance (OAuth ban): https://code.claude.com/docs/en/legal-and-compliance

### Tertiary (LOW confidence)
- Specific default model strings (A1/A2) — placeholders, user-editable.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; adapter reuse verified in code.
- Architecture (registry, gating, factory): HIGH — all six consumers read and confirmed this session.
- D-03 gemini disposition: HIGH — handler code read directly (`gemini -p` shell-out, not token replay).
- codex/scripts ToS remediation: HIGH — paths located line-precise; grep confirms scripts are standalone.
- Ollama/OpenRouter integration details: MEDIUM — official docs, not run live this session.
- Default model strings + env flag name: LOW/ASSUMED — discretion items.

**Research date:** 2026-07-08
**Valid until:** ~2026-08-07 (30 days; provider endpoints stable, but re-verify OpenRouter/Ollama model defaults at plan time).

### Ready for Planning
Research complete. The D-03 blocker is resolved (gemini-cli is ToS-clean, keep local-only). Planner can build the registry-first plan.
