---
phase: 22-ai-provider-realignment
plan: 04
subsystem: ai
tags: [provider-factory, ai-providers, openrouter, local-ai, registry, refactor]
requires:
  - "src/lib/ai/provider-registry.ts (getProviderDescriptor, ProviderDescriptor, PROVIDER_REGISTRY) — Plan 01"
provides:
  - "Registry-driven createAIProvider (CLI short-circuit + null-gate + placeholder-key path)"
  - "Registry-derived isConfigured in ai-settings.ts"
  - "Working OpenRouter + keyless Local AI provider construction (openai-compat adapter)"
affects:
  - "Plan 05 (route + UI consumers — endpoint validation, availableProviders)"
tech-stack:
  added: []
  patterns:
    - "Factory dispatch driven off descriptor flags (isCliProvider / requiresApiKey), not hardcoded id lists (D-05)"
    - "Placeholder-key injection for keyless providers via descriptor.placeholderKey (Pitfall 1)"
    - "OpenRouter + Local AI ride the existing openai-compat adapter — no new adapter files (D-00a)"
key-files:
  created: []
  modified:
    - src/lib/ai/provider-factory.ts
    - src/lib/ai/ai-settings.ts
    - src/lib/ai/__tests__/provider-factory.test.ts
decisions:
  - "CLI branch is entered off descriptor.isCliProvider, then dispatched via a small switch on config.provider (the four CLI create functions have distinct signatures); the branch selection — not the dispatch — is the registry-driven part per the plan's action note."
  - "endpointUrl fallback unified to config.endpointUrl || descriptor.defaultEndpoint; openai-compat has no defaultEndpoint so it resolves to undefined — behavior identical to the prior config.endpointUrl || undefined."
metrics:
  duration: ~2min
  completed: 2026-07-08
  tasks: 3
  files: 3
status: complete
---

# Phase 22 Plan 04: Registry-Driven Factory + OpenRouter/Local AI Summary

Routed provider construction and configured-state through the Plan 01 registry (D-05): `createAIProvider`'s CLI short-circuit and API-key null-gate are now driven off descriptor flags instead of hardcoded id lists, `isConfigured` derives from the descriptor, and OpenRouter (real key + default endpoint) and Local AI (blank key → injected `"ollama"` placeholder) now construct successfully via the existing openai-compat adapter with no new adapter code and no schema change.

## What Was Built

- **`provider-factory.ts`** — imports `getProviderDescriptor`; looks up the descriptor and returns `null` for unknown ids (no descriptor). The CLI branch is entered when `descriptor.isCliProvider`, then dispatches to the matching CLI create function by id. The blanket `if (!config.apiKey) return null` became conditional: `if (descriptor.requiresApiKey && !config.apiKey) return null`. `openai-compat` / `openrouter` / `local` all construct via `createOpenAICompatProvider(config.apiKey || descriptor.placeholderKey || "", config.model, config.endpointUrl || descriptor.defaultEndpoint)`. `anthropic` unchanged.
- **`ai-settings.ts`** — replaced the four-way hardcoded CLI id list in `isConfigured` with a registry-derived computation: configured when `provider !== "none"` AND (`descriptor?.isCliProvider === true` OR `descriptor?.requiresApiKey === false` OR `decryptedKey !== ""`). Encryption (`encrypt`/`decrypt`), the single-row `findFirst({ where: { id: 1 } })`, and `updateAISettings` upsert are all untouched.
- **`__tests__/provider-factory.test.ts`** — three new cases: OpenRouter with a real key + blank endpoint returns a provider with `chat`/`streamChat` (PROV-01); OpenRouter with an empty key returns `null` (requiresApiKey true); Local AI with a BLANK key returns a provider (PROV-02 / Pitfall 1 guard). Existing openai-compat "empty key → null" case left unchanged.

## Verification

- `npm run type-check` exits 0 (proves openrouter/local ids are valid `AIProviderType` members and the descriptor fields typecheck).
- `npx vitest run src/lib/ai/__tests__/provider-factory.test.ts` — 8/8 passed (3 new cases green).
- `grep -c 'getProviderDescriptor'` = 2 in provider-factory.ts and 2 in ai-settings.ts.
- `grep -c 'descriptor.requiresApiKey'` = 1 and `grep -c 'descriptor.placeholderKey'` = 1 in provider-factory.ts.
- Hardcoded CLI id list gone from isConfigured (`grep -Ec '=== "claude-cli"|...'` = 0); `encrypt(`/`decrypt(` each still present.
- `grep -Rc 'openrouter.ts\|ollama.ts' src/lib/ai/providers/` = 0 (no new adapter files); `prisma/schema.prisma` untouched.

## Deviations from Plan

None — plan executed as written. Two discretionary implementation choices are recorded in frontmatter `decisions`: the CLI dispatch keeps a per-id `switch` inside the `isCliProvider` branch (the CLI create functions differ), and the `endpointUrl` fallback was unified to `descriptor.defaultEndpoint` (resolves to `undefined` for openai-compat, preserving prior behavior). Both are within the plan's stated latitude.

## Threat Mitigations Applied

| Threat ID | Disposition | How mitigated here |
|-----------|-------------|--------------------|
| T-22-10 | mitigate | Factory falls back to `descriptor.defaultEndpoint` for empty endpoints and never fetches an arbitrary URL at construction; URL scheme-allowlist validation stays deferred to the Plan 05 route (as specified). |
| T-22-11 | mitigate | Encryption reused unchanged; injected placeholder key `"ollama"` is a non-secret dummy; `isConfigured` returns only a boolean — no key surfaces to the client. |
| T-22-12 | accept | `provider` is a free `String @default("none")`; `openrouter`/`local` ids need no migration; schema.prisma not touched. |
| T-22-SC | accept | No packages installed. |

## Notes for Downstream Plans

- Plan 05 (route/UI) still owns endpointUrl scheme-allowlist validation before persist (T-22-10) and the `availableProviders: filterProvidersForMode(mode)` server-side gate.
- The factory now trusts `descriptor.defaultEndpoint` for empty endpoints — Plan 05's validation must run at persist time, not construction time.

## Self-Check: PASSED

- FOUND: src/lib/ai/provider-factory.ts
- FOUND: src/lib/ai/ai-settings.ts
- FOUND: src/lib/ai/__tests__/provider-factory.test.ts
- FOUND commits: d981b87 (Task 1), 6323429 (Task 2), cdaf932 (Task 3)
