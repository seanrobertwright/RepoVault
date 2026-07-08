---
phase: 22-ai-provider-realignment
plan: 01
subsystem: ai
tags: [provider-registry, ai-providers, openrouter, local-ai, refactor]
requires: []
provides:
  - "src/lib/ai/provider-registry.ts (ProviderDescriptor, PROVIDER_REGISTRY, filterProvidersForMode, getProviderDescriptor)"
  - "AIProviderType union extended with openrouter + local"
affects:
  - "Plan 04 (factory reads registry)"
  - "Plan 05 (route + UI consumers read registry / availableProviders)"
tech-stack:
  added: []
  patterns:
    - "Single static descriptor registry as sole source of provider identity (D-05)"
    - "Pure mode filter with server-side env read confined to the route (D-04)"
key-files:
  created:
    - src/lib/ai/provider-registry.ts
    - src/lib/ai/__tests__/provider-registry.test.ts
  modified:
    - src/lib/ai/types.ts
decisions:
  - "github-copilot descriptor label set to exactly \"GitHub Models\" (not the fuller UI-SPEC \"GitHub Models (uses gh CLI)\") so the Task 3 exact-match assertion and downstream label consumers agree; the UI-SPEC parenthetical can live in help copy, not the label field."
  - "none descriptor carries shortLabel \"Disabled\" and defaultModel \"\" to satisfy the non-empty-shortLabel invariant while keeping it authType none."
metrics:
  duration: ~8min
  completed: 2026-07-08
  tasks: 3
  files: 3
status: complete
---

# Phase 22 Plan 01: Provider Registry Summary

Created the single authoritative provider registry (D-05) — one `ProviderDescriptor` array plus a pure mode filter and lookup helper — and extended the `AIProviderType` union with `openrouter` and `local`, collapsing the previously ~6-spot provider-identity duplication into one descriptor list that Plans 04/05 will consume.

## What Was Built

- **`AIProviderType` union** (`src/lib/ai/types.ts`): added `"openrouter"` and `"local"` members. All existing members verbatim; `github-copilot` id preserved (D-00c — no rename, no DB migration). `AIProviderConfig` untouched.
- **`provider-registry.ts`**: `ProviderDescriptor` interface (14 fields per RESEARCH Pattern 1), `PROVIDER_REGISTRY` with exactly one descriptor per union member (9 total: `none`, `anthropic`, `openai-compat`, `openrouter`, `local`, `codex-cli`, `gemini-cli`, `claude-cli`, `github-copilot`), `filterProvidersForMode(mode)` (pure `PROVIDER_REGISTRY.filter(p => mode === "local" || p.availableInRemote)`), and `getProviderDescriptor(id)`. Encodes OpenRouter (`https://openrouter.ai/api/v1`, `openai/gpt-4o-mini`, key-required), Local AI (`http://localhost:11434/v1`, `llama3.1`, keyless + `placeholderKey "ollama"`), and the GitHub Models relabel. Reads no env (secret discipline — DEPLOYMENT_MODE read deferred to Plan 05 route).
- **`provider-registry.test.ts`**: 9 assertions across single-source, remote-filter, relabel, and keyless-local invariants (PROV-01/02/05, D-03/04). All green.

## Verification

- `npm run type-check` exits 0 (proves every registry `id` is a valid `AIProviderType` — no drift; T-22-02 mitigated).
- `npx vitest run src/lib/ai/__tests__/provider-registry.test.ts` — 9/9 passed.
- `grep -c 'process.env'` = 0 and `grep -c 'NEXT_PUBLIC_'` = 0 in the shared module (T-22-03 mitigated — no env read/secret leak).
- `grep -c '"GitHub Models"'` = 2 with `github-copilot` id preserved; OpenRouter/Local endpoints and `"ollama"` placeholder present.
- Remote filter test asserts zero `isCliProvider` descriptors leak to remote (T-22-01 mitigated, D-04).

## Deviations from Plan

None — plan executed as written. Two minor discretionary string choices were resolved (see frontmatter `decisions`): the `github-copilot` label is exactly `"GitHub Models"` to match the Task 3 exact-match assertion, and the `none` descriptor was given a `"Disabled"` shortLabel / empty `defaultModel` to satisfy the non-empty-shortLabel invariant. Both are within the planner-discretion latitude the UI-SPEC granted for label strings.

## Threat Mitigations Applied

| Threat ID | Disposition | How mitigated here |
|-----------|-------------|--------------------|
| T-22-01 | mitigate | All 4 CLI descriptors set `availableInRemote:false`; test asserts `filterProvidersForMode("remote")` excludes all CLI providers. |
| T-22-02 | mitigate | `id: AIProviderType` typing + type-check gate (exit 0). |
| T-22-03 | mitigate | 0 `process.env` / 0 `NEXT_PUBLIC_` in the module. |
| T-22-SC | accept | No packages installed. |

## Notes for Downstream Plans

- Plan 04 (factory): drive the CLI short-circuit off `descriptor.isCliProvider` and the null-gate off `descriptor.requiresApiKey`; for `openai-compat`/`openrouter`/`local` pass `config.apiKey || descriptor.placeholderKey || ""` and `config.endpointUrl || descriptor.defaultEndpoint`.
- Plan 05 (route/UI): read `DEPLOYMENT_MODE` server-side, ship `availableProviders: filterProvidersForMode(mode)`; replace the four client literal maps (`PROVIDERS`, `PROVIDER_MODELS`, `CLI_PROVIDERS`, `CLI_MAP`, plus `PROVIDER_LABELS`/`PROVIDER_SHORT`) with descriptor reads.

## Self-Check: PASSED

- FOUND: src/lib/ai/provider-registry.ts
- FOUND: src/lib/ai/__tests__/provider-registry.test.ts
- FOUND: src/lib/ai/types.ts (modified)
- FOUND commits: e8ea8cf (Task 1), ed04e73 (Task 2), b92387d (Task 3)
