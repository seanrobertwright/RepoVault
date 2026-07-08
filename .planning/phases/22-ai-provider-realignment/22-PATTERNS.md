# Phase 22: AI Provider Realignment - Pattern Map

**Mapped:** 2026-07-08
**Files analyzed:** 12 (2 new, 8 modified, 4 relocated)
**Analogs found:** 12 / 12 (all in-repo — this phase is a refactor of existing infrastructure)

> This phase adds no adapter code and no packages. Every new/modified file has a strong in-repo analog because the work is *unifying six duplicated provider tables into one registry* and *deleting a ToS-violating auth path*. The planner should copy patterns verbatim from the analogs below rather than invent new structure.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `src/lib/ai/provider-registry.ts` (NEW) | config / model | transform (static descriptor list + filter fn) | `src/lib/ai/types.ts` (`AIProviderType` union) + the 6 duplicated maps | role-match (no registry exists yet) |
| `src/lib/ai/__tests__/provider-registry.test.ts` (NEW) | test | request-response | `src/lib/ai/__tests__/provider-factory.test.ts` | exact |
| `src/lib/ai/providers/__tests__/codex-cli.test.ts` (NEW) | test | request-response | `src/lib/ai/__tests__/provider-factory.test.ts` | role-match |
| `src/lib/ai/provider-factory.ts` (MODIFY) | factory / service | request-response | itself (extend switch to read registry) | exact |
| `src/lib/ai/providers/codex-cli.ts` (MODIFY) | provider / service | request-response | `src/lib/ai/providers/github-copilot.ts` (clean key-only shape) | exact |
| `src/lib/ai/ai-settings.ts` (MODIFY) | service / persistence | CRUD | itself (`isConfigured` derives from registry) | exact |
| `src/lib/ai/types.ts` (MODIFY) | model | transform | itself (extend union) | exact |
| `src/components/ai/ai-settings-page.tsx` (MODIFY) | component | request-response | itself (maps → registry) | exact |
| `src/app/(dashboard)/settings/settings-client.tsx` (MODIFY) | component | request-response | itself (`PROVIDER_LABELS` → registry) | exact |
| `src/components/layout/ai-status-indicator.tsx` (MODIFY) | component | request-response | itself (`PROVIDER_SHORT` → registry) | exact |
| `src/app/api/settings/ai/route.ts` (MODIFY) | route | request-response | itself (add server-side `availableProviders`) | exact |
| `scripts/{query,compile,lint,flush}.py` (RELOCATE) | utility (out-of-app) | batch | N/A — removed from repo | no analog (intended) |

## Pattern Assignments

### `src/lib/ai/provider-registry.ts` (NEW — config/model, transform)

**Analogs:** the six literals this file replaces (all read this session):
- `types.ts:65-72` — `AIProviderType` union (registry `id` must stay a member of this)
- `ai-settings-page.tsx:6-14` `PROVIDERS`, `:16-23` `PROVIDER_MODELS`, `:26` `CLI_PROVIDERS`, `:273-297` `CLI_MAP`
- `settings-client.tsx:94-102` `PROVIDER_LABELS`
- `ai-status-indicator.tsx:17-24` `PROVIDER_SHORT`

**Union to preserve/extend** (`types.ts:65-72`) — add `openrouter` and `local` (Open Question A4 recommends distinct ids); keep `github-copilot` id unchanged (D-00c):
```typescript
export type AIProviderType =
  | "anthropic"
  | "github-copilot"
  | "openai-compat"
  | "codex-cli"
  | "gemini-cli"
  | "claude-cli"
  | "none";
```

**Descriptor shape** — RESEARCH Pattern 1 (`22-RESEARCH.md:163-178`) is the authoritative field list. Each descriptor must carry the data every consumer below currently hardcodes: `label` (from `PROVIDERS`), `shortLabel` (from `PROVIDER_SHORT`), `models` (from `PROVIDER_MODELS`), `isCliProvider` (from `CLI_PROVIDERS` set), `cliDescription`/`cliEnvVar` (from `CLI_MAP`), plus the new `defaultEndpoint`, `defaultModel`, `authType`, `requiresApiKey`, `placeholderKey`, `availableInRemote`, `endpointEditable`.

**Filter fn** — RESEARCH Pattern 2 (`22-RESEARCH.md:186-192`). The registry exports a pure `filterProvidersForMode(mode)`; it does NOT read env itself (env read happens server-side, see route below):
```typescript
export function filterProvidersForMode(mode: "local" | "remote"): ProviderDescriptor[] {
  return PROVIDER_REGISTRY.filter(p => mode === "local" || p.availableInRemote);
}
```

**Concrete values to encode** (from research Code Examples `22-RESEARCH.md:296-299`):
- OpenRouter: `defaultEndpoint: "https://openrouter.ai/api/v1"`, `defaultModel: "openai/gpt-4o-mini"`, `requiresApiKey: true`, `availableInRemote: true`, `endpointEditable: true`, no `placeholderKey`.
- Local AI: `defaultEndpoint: "http://localhost:11434/v1"`, `defaultModel: "llama3.1"`, `requiresApiKey: false`, `placeholderKey: "ollama"`, `availableInRemote: true`, `endpointEditable: true`.
- All CLI ids (`claude-cli`, `codex-cli`, `gemini-cli`, `github-copilot`): `isCliProvider: true`, `availableInRemote: false`.
- `github-copilot`: `label: "GitHub Models"`, `shortLabel: "GitHub Models"` (PROV-05 relabel; id unchanged).

---

### `src/lib/ai/provider-factory.ts` (MODIFY — factory, request-response)

**Analog:** itself, `provider-factory.ts:9-50`.

**Current CLI short-circuit** (`:16-31`) — preserve this behavior but drive it off `descriptor.isCliProvider` instead of hardcoded id checks:
```typescript
// CLI providers don't need an API key
if (config.provider === "claude-cli")   return createClaudeCLIProvider(config.model);
if (config.provider === "codex-cli")    return createCodexCLIProvider(config.model);
if (config.provider === "gemini-cli")   return createGeminiCLIProvider(config.model);
if (config.provider === "github-copilot") return createGitHubCopilotProvider(config.model);
```

**Null-gate to make registry-aware** (`:34-46`) — this is Pitfall 1 (`22-RESEARCH.md:240-244`). The blanket `if (!config.apiKey) return null` must become conditional on `descriptor.requiresApiKey`, and the openai-compat construction must inject the placeholder key + default endpoint:
```typescript
// CURRENT — blocks keyless Local AI:
if (!config.apiKey) return null;
switch (config.provider) {
  case "openai-compat":
    return createOpenAICompatProvider(config.apiKey, config.model, config.endpointUrl || undefined);
}
```
Target (RESEARCH Pattern 3, `:196-205`): for `openai-compat` / `openrouter` / `local`, call
`createOpenAICompatProvider(config.apiKey || descriptor.placeholderKey || "", config.model, config.endpointUrl || descriptor.defaultEndpoint)`, and only null-gate when `descriptor.requiresApiKey && !config.apiKey`.

**Adapter is unchanged** — `openai-compat.ts:14-21` already accepts `(apiKey, model, baseURL?)`. Do NOT create new adapter files (Anti-Pattern, `22-RESEARCH.md:208`).

---

### `src/lib/ai/providers/codex-cli.ts` (MODIFY — provider, request-response)

**Analog for the target shape:** `github-copilot.ts:1-23` — the clean "get a key/token, hand it to `createOpenAICompatProvider`, no OAuth" pattern. Codex should collapse toward this simplicity.

**Delete these exact spans** (D-01 / Pitfall 2, `22-RESEARCH.md:246-250`):
- `:18` `const OPENAI_TOKEN_URL = "https://oauth2.openai.com/token";`
- `:22-27` the `tokens` field of `interface CodexAuth`
- `:40-74` `refreshCodexToken` (contains hardcoded `client_id: "app_EMoamEEZ73f0CkXaXp7hrann"`)
- `:76-85` `isTokenExpired`
- `:100-106` the `tokens.access_token` branch of `getCodexAccessToken`
- `:112` the `auth?.tokens?.access_token` fallback in `isCodexCLIAvailable`

**Target `getCodexAccessToken`** (research Code Example `22-RESEARCH.md:278-282`) — real key only:
```typescript
async function getCodexApiKey(): Promise<string | null> {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  const auth = await readCodexAuth();
  return auth?.OPENAI_API_KEY ?? null;   // never tokens.access_token
}
```

**Target `isCodexCLIAvailable`** (`:109-113` reduced):
```typescript
export async function isCodexCLIAvailable(): Promise<boolean> {
  if (process.env.OPENAI_API_KEY) return true;
  const auth = await readCodexAuth();
  return !!auth?.OPENAI_API_KEY;
}
```

**Keep unchanged:** `readCodexAuth` (`:31-38`), the `createClient` baseURL `https://api.openai.com/v1` (`:126-130`), and all three chat/stream methods (`:138-327`). Only the error message in `getFreshClient` (`:134`) changes to state a real `OPENAI_API_KEY` is required.

**Grep gate (PROV-03):** after edit, `oauth2.openai.com`, `access_token`, `refresh_token`, `client_id` must return 0 matches in this file.

---

### `src/lib/ai/ai-settings.ts` (MODIFY — service, CRUD)

**Analog:** itself, `ai-settings.ts:39-45`.

**Current hardcoded `isConfigured`** — replace the id-list with a registry `authType`/`isCliProvider` derivation:
```typescript
isConfigured:
  settings.provider === "claude-cli" ||
  settings.provider === "codex-cli" ||
  settings.provider === "gemini-cli" ||
  settings.provider === "github-copilot" ||
  (decryptedKey !== "" && settings.provider !== "none"),
```
Target: `isCliProvider` → configured by presence of the CLI; `requiresApiKey === false` (Local AI) → configured; else `decryptedKey !== ""`. Look up the descriptor by `settings.provider`.

**Keep unchanged:** the single-row `findFirst({ where: { id: 1 } })` persistence (`:11`), `encrypt`/`decrypt` reuse (`:2,25-31,65-69`), and the `updateAISettings` upsert (`:72-76`). New providers reuse this verbatim — no schema/migration (free-string `provider`, `schema.prisma:334`).

---

### `src/components/ai/ai-settings-page.tsx` (MODIFY — component, request-response)

**Analog:** itself. Replace four literals (`PROVIDERS` `:6`, `PROVIDER_MODELS` `:16`, `CLI_PROVIDERS` `:26`, `CLI_MAP` `:273`) with registry reads.

**Endpoint field gating** — currently hardcoded to one id (`:148-162`):
```typescript
{provider === "openai-compat" && (
  <div className="mb-6">
    <input type="url" value={endpointUrl} ... placeholder="https://api.openai.com/v1 (leave blank for default)" />
  </div>
)}
```
Target (Claude's Discretion): show when `descriptor.endpointEditable`, prefill with `descriptor.defaultEndpoint`. Model `<select>` at `:140-145` becomes free-text when `descriptor.models` is undefined (OpenRouter/Local).

**CLI panel selection** — `CLIStatusPanel` (`:299`) currently keys off `CLI_MAP`; drive it off `descriptor.isCliProvider` (Open Question 3).

**Available list source:** fetch the server-filtered list (see route below) rather than the hardcoded `PROVIDERS` array — this is how D-04 reaches the dropdown without leaking `DEPLOYMENT_MODE` to the client.

---

### `src/app/(dashboard)/settings/settings-client.tsx` (MODIFY — component)

**Analog:** itself, `PROVIDER_LABELS` (`:94-102`). Replace with `descriptor.label`. The `github-copilot` entry (`:100` `"GitHub Copilot"`) becomes `"GitHub Models"` (PROV-05).

---

### `src/components/layout/ai-status-indicator.tsx` (MODIFY — component)

**Analog:** itself, `PROVIDER_SHORT` (`:17-24`). Replace with `descriptor.shortLabel`. `github-copilot` short label (`:22` `"Copilot"`) becomes `"GitHub Models"` (PROV-05).

---

### `src/app/api/settings/ai/route.ts` (MODIFY — route, request-response)

**Analog:** itself, `GET` (`:6-24`). This is the server boundary where `DEPLOYMENT_MODE` is read (Pattern 2, Open Question 2 recommends extending this payload rather than a new route).

**Current GET payload** — extend with `availableProviders`:
```typescript
export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const settings = await getAISettings();
  return NextResponse.json({ provider: settings.provider, model: settings.model, ... });
}
```
Target: read `const mode = process.env.DEPLOYMENT_MODE === "remote" ? "remote" : "local";` server-side, add `availableProviders: filterProvidersForMode(mode)` to the JSON. **Never** use `NEXT_PUBLIC_DEPLOYMENT_MODE` (Anti-Pattern `22-RESEARCH.md:210`; Security `:401`). Note the existing "Never send the actual API key to the client" comment (`:14`) — the same server-only discipline applies to the mode flag.

---

### `src/lib/ai/__tests__/provider-registry.test.ts` (NEW — test) & `providers/__tests__/codex-cli.test.ts` (NEW — test)

**Analog:** `provider-factory.test.ts:1-60`.

**Test file conventions to copy** (`:1-6`):
```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createAIProvider } from "../provider-factory";
import type { AIProviderConfig } from "../types";
```

**Factory test extensions** (add cases to existing file, mirroring `:27-38`): OpenRouter with real key + default endpoint returns a provider; Local AI with **blank** key returns a provider (guards Pitfall 1 — the current `:17-25` "returns null when apiKey is empty" test asserts the OLD behavior and must be scoped to `requiresApiKey` providers only).

**Registry test:** assert `filterProvidersForMode("remote")` excludes all `isCliProvider`; `("local")` includes all; every id has a `label`/`shortLabel`; `github-copilot` label is `"GitHub Models"`.

**Codex test:** real-`OPENAI_API_KEY`-only behavior; plus a source-level grep gate that `oauth2.openai.com`/`access_token` are gone.

---

## Shared Patterns

### Single-source registry consumption (D-05)
**Source:** `src/lib/ai/provider-registry.ts` (NEW)
**Apply to:** factory, `ai-settings.ts` isConfigured, `ai-settings-page.tsx`, `settings-client.tsx`, `ai-status-indicator.tsx`, the settings route.
Every consumer looks up a descriptor by provider id and reads its fields — no consumer keeps an independent literal. Pitfall 4 (`22-RESEARCH.md:258-262`): grep each old map name after refactor to confirm zero surviving literals.

### openai-compat adapter reuse (no new adapters)
**Source:** `src/lib/ai/providers/openai-compat.ts:14-21`
**Apply to:** OpenRouter, Local AI, GitHub Models — all ride `createOpenAICompatProvider(apiKey, model, baseURL?)`.
```typescript
export function createOpenAICompatProvider(apiKey: string, model: string, baseURL?: string): AIProvider {
  const client = observeOpenAI(new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) }));
  ...
}
```
`github-copilot.ts:22` is the reference: `createOpenAICompatProvider(token, model, GITHUB_MODELS_BASE_URL)`.

### Encryption-at-rest for keys (unchanged)
**Source:** `src/lib/ai/ai-settings.ts:2,25-31,65-69` (`encrypt`/`decrypt` + `isEncryptionConfigured` via `AI_ENCRYPTION_KEY`)
**Apply to:** new providers' key persistence — reuse unchanged, never hand-roll (Security V6, `22-RESEARCH.md:393`).

### Server-only secret discipline
**Source:** `src/lib/auth.ts:76-85,146-158` (`getGitHubAccessToken`, HARD-08 comment: token intentionally NOT attached to client session) and `route.ts:14` ("Never send the actual API key to the client")
**Apply to:** `DEPLOYMENT_MODE` read in the settings route — the flag is a server secret; the client only receives the already-filtered `availableProviders` list. This mirrors the codebase's established "compute server-side, ship only the safe projection" pattern. No `NEXT_PUBLIC_` env.

### Auth guard on settings routes
**Source:** `src/lib/auth.ts:125-131` `requireAuth` / the inline `auth()` null-check at `route.ts:7-10,27-30`
**Apply to:** any new/extended AI settings endpoint — already behind auth (Security V4, `22-RESEARCH.md:391`); preserve it.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `scripts/{query,compile,lint,flush}.py` (+ `config.py`/`utils.py` siblings) | utility (out-of-app) | batch | Relocation/gitignore only (D-02). No `src/` import path (grep: 0 matches). No in-app pattern applies — they leave the shipped repo entirely. Move the mutually-importing sibling set together. |

## Metadata

**Analog search scope:** `src/lib/ai/` (types, factory, ai-settings, providers/*), `src/components/ai/`, `src/components/layout/`, `src/app/(dashboard)/settings/`, `src/app/api/settings/ai/`, `src/lib/ai/__tests__/`, `src/lib/auth.ts`
**Files scanned:** 12 read directly this session (all line ranges the research cited, verified)
**Pattern extraction date:** 2026-07-08

**Note on RLM Navigator:** CLAUDE.md mandates the RLM workflow; the RLM daemon tools were not available in this agent's toolset, so I fell back to targeted `Read` with offset/limit on the exact line ranges the research pinned (per the fallback clause in the task prompt). No full-file scans beyond the ≤2000-line provider modules.
