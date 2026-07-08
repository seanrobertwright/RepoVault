---
phase: 22-ai-provider-realignment
reviewed: 2026-07-08T17:32:58Z
depth: standard
files_reviewed: 12
files_reviewed_list:
  - src/app/(dashboard)/settings/settings-client.tsx
  - src/app/api/settings/ai/route.ts
  - src/components/ai/ai-settings-page.tsx
  - src/components/layout/ai-status-indicator.tsx
  - src/lib/ai/__tests__/provider-factory.test.ts
  - src/lib/ai/__tests__/provider-registry.test.ts
  - src/lib/ai/ai-settings.ts
  - src/lib/ai/provider-factory.ts
  - src/lib/ai/provider-registry.ts
  - src/lib/ai/providers/__tests__/codex-cli.test.ts
  - src/lib/ai/providers/codex-cli.ts
  - src/lib/ai/types.ts
findings:
  critical: 1
  warning: 5
  info: 3
  total: 9
status: issues_found
---

# Phase 22: Code Review Report

**Reviewed:** 2026-07-08T17:32:58Z
**Depth:** standard
**Files Reviewed:** 12
**Status:** issues_found

## Summary

Reviewed the Phase 22 AI provider realignment: the new provider registry, the
registry-driven factory (OpenRouter + Local AI), the "honest" codex-cli path, the
deployment-mode gate + SSRF endpoint guard, and the GitHub Models relabel.

Positive verification of the two most sensitive contracts:

- **No decrypted-key leak.** `getAISettings` decrypts server-side, but the GET
  route (`route.ts:42-51`) returns only `hasApiKey: settings.apiKey !== ""` — the
  key itself never crosses to the client. Confirmed no other reviewed consumer
  ships the plaintext key.
- **codex-cli is honest.** The OAuth/subscription replay path is gone; the source
  guard test (`codex-cli.test.ts:56-79`) enforces this, and `getCodexApiKey`
  resolves only a real `OPENAI_API_KEY`.

However, the headline security control — the "deployment-mode **server-side**
gate" — is not actually enforced server-side. It filters only the GET dropdown;
the write path and the factory ignore `availableInRemote`. That is the one
BLOCKER. Five WARNINGs cover a codex empty-env masking bug, a client null-deref
crash path, the residual SSRF surface, dropped token-usage accounting, and an
unguarded `JSON.parse`.

No `<structural_findings>` block was provided, so this report is entirely
narrative findings.

## Critical Issues

### CR-01: Deployment-mode gate is UI-only — CLI providers remain usable in remote mode via direct PUT

**File:** `src/app/api/settings/ai/route.ts:39-50, 54-81`
**Issue:**
The deployment-mode gate is described as a "server-side gate" whose purpose
(D-04) is to keep CLI providers (which spawn host subprocesses / read host
credentials such as `~/.codex/auth.json`, `GH_TOKEN`, `CLAUDE_OAUTH_CREDENTIALS`)
out of an internet-reachable remote deployment. But `filterProvidersForMode(mode)`
is invoked in exactly one place — the GET handler, to build the dropdown list.

The `PUT` handler performs **no** mode check: it validates `endpointUrl` and then
calls `updateAISettings(body)` with whatever `provider` string the caller sent.
Likewise `createAIProvider` (`provider-factory.ts:26-38`) dispatches CLI providers
purely off `descriptor.isCliProvider` and never consults `availableInRemote`.

Grep confirms `filterProvidersForMode` / `availableInRemote` are referenced only
in the registry + the GET handler — nowhere on the write or execution path.

Result: in `DEPLOYMENT_MODE=remote`, an authenticated client can simply
`PUT {"provider":"codex-cli"}` (bypassing the filtered dropdown), it persists, and
the next AI request constructs the CLI provider on the remote host. The gate is
presentational, not a boundary. This directly contradicts the phase's stated
security control and matters precisely for the "internet-reachable" scope this
milestone targets.

**Fix:** Enforce the mode on the write path (and ideally defense-in-depth in the
factory). In the PUT handler:
```ts
if (typeof body.provider === "string") {
  const mode = process.env.DEPLOYMENT_MODE === "remote" ? "remote" : "local";
  const allowed = filterProvidersForMode(mode).some((p) => p.id === body.provider);
  if (!allowed) {
    return NextResponse.json(
      { error: "Provider is not available in this deployment mode" },
      { status: 400 }
    );
  }
}
```
Optionally also short-circuit in `createAIProvider` when
`mode === "remote" && !descriptor.availableInRemote` so a pre-existing stale DB
row cannot activate a CLI provider after a local→remote redeploy.

## Warnings

### WR-01: Empty-string `OPENAI_API_KEY` masks a valid `auth.json` key (inconsistent null vs. truthy checks)

**File:** `src/lib/ai/providers/codex-cli.ts:36-45, 64-71`
**Issue:**
`getCodexApiKey` uses nullish coalescing:
`process.env.OPENAI_API_KEY ?? (await readCodexAuth())?.OPENAI_API_KEY ?? null`.
An empty string (`OPENAI_API_KEY=""`, common in Docker `env` blocks) is **not**
nullish, so `getCodexApiKey` returns `""` and never consults `auth.json`.
Meanwhile `isCodexCLIAvailable` uses a truthy test (`if (process.env.OPENAI_API_KEY)`)
which treats `""` as absent and *does* fall through to `auth.json`.

Concrete break: env var set to `""`, valid key in `auth.json` →
`isCodexCLIAvailable()` returns `true`, `createCodexCLIProvider` returns a
provider, but the first `chat`/`stream` call runs `getFreshClient`, gets `""`
from `getCodexApiKey`, hits `if (!token)` and throws "Codex requires a real
OPENAI_API_KEY…" despite a perfectly valid `auth.json`. The two functions
disagree on what "present" means.

**Fix:** Make both use the same emptiness semantics — treat empty as absent in
`getCodexApiKey`:
```ts
async function getCodexApiKey(): Promise<string | null> {
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey) return envKey;
  return (await readCodexAuth())?.OPENAI_API_KEY || null;
}
```

### WR-02: Null dereference crash in AI settings page when the settings fetch errors

**File:** `src/components/ai/ai-settings-page.tsx:45, 63-66, 97, 113, 133`
**Issue:**
The component guards `settings` inconsistently. Line 66 and 120 use `settings?.`,
but line 113 (`{settings.hasApiKey && …}`) and line 133
(`settings.hasApiKey ? … : …`) dereference `settings` non-optionally.

`useAISettings()` returns `{ data: settings, isLoading }`. On a fetch error,
`isLoading` is `false` and `settings` is `undefined`, so the early return at
line 59 does not fire. Because `provider` initializes to `""` (line 37) and
`"" !== "none"`, the `provider !== "none"` block (line 97) renders. `descriptor`
is `undefined` (no registry entry for `""`), so `isCLIProvider` is `false`, and
rendering reaches line 113 → `settings.hasApiKey` → `TypeError: Cannot read
properties of undefined` → the settings page white-screens.

**Fix:** Use optional chaining consistently and/or guard on `settings`:
```tsx
if (isLoading || !settings) {
  return <div className="p-6 text-gray-400">Loading AI settings...</div>;
}
```
(then `settings.hasApiKey` is safe), or change lines 113/133 to `settings?.hasApiKey`.

### WR-03: SSRF guard permits HTTPS to any host, and the write path does not validate `provider` at all

**File:** `src/app/api/settings/ai/route.ts:16-27, 54-73`; `src/lib/ai/ai-settings.ts:53-82`
**Issue:**
`isValidEndpointUrl` accepts **any** `https:` URL (`route.ts:19`), with no host
allowlist. The persisted `endpointUrl` is later used server-side by
`createOpenAICompatProvider` to make outbound requests. In the internet-reachable
deployment this milestone targets, this leaves a residual SSRF surface: an
attacker-controlled (or CSRF-driven) settings write can point the server at
internal HTTPS services (`https://192.168.x.x`, `https://internal-svc`, etc.).
The `http`→loopback-only rule blocks the classic `http://169.254.169.254` cloud
metadata vector, which mitigates the most common case, but internal HTTPS targets
remain reachable.

Separately, `updateAISettings` (and the PUT handler) never validate that
`provider` is a known registry id, so arbitrary strings persist. Combined with
CR-01, this is the same missing-validation gap on the write path.

**Fix:** Given single-user scope the impact is bounded, but tighten the guard:
reject `https:` hosts that resolve to private/loopback/link-local ranges, or
restrict non-loopback endpoints to an explicit allowlist. At minimum validate
`provider` against `getProviderDescriptor(body.provider)` before persisting.

### WR-04: Intermediate tool-call rounds' token usage is never emitted — under-counts spend against the daily cap

**File:** `src/lib/ai/providers/codex-cli.ts:198-208, 211-213`
**Issue:**
In `streamChatWithTools`, usage is only surfaced when a round has **no** tool
calls (`if (chunk.usage && !hasToolCalls)`, line 198). Every round that *does*
issue tool calls consumes prompt+completion tokens, but its `chunk.usage` is
dropped — the loop continues to the next round without ever yielding a `done`
chunk carrying those tokens. Only the terminal (no-tool) round reports usage.

Since AI usage drives the daily spend cap (`aiDailyCapCents`), multi-round
tool-use conversations systematically under-report cost, weakening the cap.
There is also a latent ordering bug: if a `usage` chunk arrived before any
`tool_calls` delta, line 198 would fire prematurely and `return`, aborting the
tool loop (low likelihood given OpenAI emits usage last, but the guard is fragile).

**Fix:** Accumulate `chunk.usage` per round into running totals and emit them
(e.g., fold intermediate-round usage into the final `done`), rather than
discarding usage whenever `hasToolCalls` is true. Also apply the same `?? 0`
defensiveness used in `streamChat` (lines 124-125) to `prompt_tokens` /
`completion_tokens` at lines 203-204.

### WR-05: Unguarded `JSON.parse(settings.features)` can 500 the settings GET

**File:** `src/lib/ai/ai-settings.ts:44`; consumed by `src/app/api/settings/ai/route.ts:35`
**Issue:**
`features: JSON.parse(settings.features)` runs with no try/catch. If the
`features` column is ever empty/`null`/corrupted (manual edit, failed migration,
partial write), `JSON.parse` throws. `getAISettings` is awaited in the GET
handler outside any try/catch, so the whole settings endpoint returns an
unhandled 500 and every settings screen breaks, rather than degrading to empty
features.

**Fix:** Parse defensively:
```ts
let features: Record<string, boolean> = {};
try { features = settings.features ? JSON.parse(settings.features) : {}; }
catch { features = {}; }
```

## Info

### IN-01: `window.open(data.url, "_blank")` without `noopener`

**File:** `src/components/ai/ai-settings-page.tsx:395`
**Issue:** Opening a URL in a new tab without `noopener,noreferrer` allows the
opened page to reference `window.opener` (reverse tabnabbing). Low risk since the
URL originates from the app's own API, but it is free to harden.
**Fix:** `window.open(data.url, "_blank", "noopener,noreferrer");`

### IN-02: Heavy `as`-casting of untyped usage records

**File:** `src/components/ai/ai-settings-page.tsx:287-297`
**Issue:** `usage.records` rows are typed `Record<string, unknown>` and every
field is force-cast (`r.id as number`, `r.costEstimate as number`, etc.). If the
API shape drifts, `.toFixed`/`.toLocaleString` on an unexpected type throws at
render with no compile-time signal.
**Fix:** Give `usage.records` a concrete row interface from the `use-ai` hook and
drop the per-field casts.

### IN-03: `updateAISettings` persists arbitrary provider/endpoint strings unchecked

**File:** `src/lib/ai/ai-settings.ts:64-66`
**Issue:** `provider`, `model`, and `endpointUrl` are written verbatim from the
request body with no membership/shape validation (the `AIProviderType` union is a
compile-time-only guarantee; the runtime value comes from untyped `request.json()`).
Not exploitable on its own (unknown providers just yield `null` from the factory),
but it is the root of CR-01/WR-03 and should be validated once at the boundary.
**Fix:** Validate `provider` against `getProviderDescriptor` and reject unknown ids
in the PUT handler.

---

_Reviewed: 2026-07-08T17:32:58Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
