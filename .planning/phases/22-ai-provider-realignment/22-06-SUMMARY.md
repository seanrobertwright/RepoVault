---
phase: 22-ai-provider-realignment
plan: 06
subsystem: ui
tags: [nextjs, react, ai-providers, deployment-mode, ssrf, provider-registry]

# Dependency graph
requires:
  - phase: 22-ai-provider-realignment (Plan 01)
    provides: provider-registry.ts (PROVIDER_REGISTRY, ProviderDescriptor, filterProvidersForMode, getProviderDescriptor)
provides:
  - "availableProviders field on GET /api/settings/ai (server-filtered by DEPLOYMENT_MODE)"
  - "Server-side DEPLOYMENT_MODE read (mode never leaves the server)"
  - "endpointUrl SSRF validation (URL parse + scheme allowlist) in PUT"
  - "Registry-driven AI settings page: dropdown, endpoint field, model control, CLI/key panel"
  - "OpenRouter + Local AI as first-class dropdown options; keyless Local AI save"
  - "codex real-key-required copy + GitHub Models relabel surfaced from the registry"
affects: [ai-settings, provider-selection, remote-deployment]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Server computes the visible provider list; client renders exactly what it receives (D-04 mode-as-server-secret)"
    - "UI form controls derive entirely from registry descriptors (isCliProvider, endpointEditable, models, requiresApiKey)"
    - "SSRF scheme allowlist (https, or http on loopback) before persisting user-supplied outbound URLs"

key-files:
  created: []
  modified:
    - src/app/api/settings/ai/route.ts
    - src/components/ai/ai-settings-page.tsx

key-decisions:
  - "Kept a minimal CLI_STATUS_KEYS map (provider id -> cli-status API response key) separate from the registry, since it is an API-response shape, not provider identity."
  - "Endpoint placeholder falls back to descriptor.defaultEndpoint so the field self-documents even before prefill."
  - "Local AI API-key field rendered as an explicit optional/no-key help block rather than a text input, so Save is never gated on a key."

patterns-established:
  - "Mode-gated provider visibility: DEPLOYMENT_MODE read server-side only; filtered availableProviders is the sole channel to the client."
  - "Registry-driven form: dropdown/endpoint/model/panel all read from getProviderDescriptor / availableProviders."

requirements-completed: [PROV-01, PROV-02, PROV-05]

coverage:
  - id: D1
    description: "GET /api/settings/ai returns server-filtered availableProviders; DEPLOYMENT_MODE read server-side only, no NEXT_PUBLIC_, no decrypted key leaked"
    requirement: "PROV-05"
    verification:
      - kind: other
        ref: "grep gates: DEPLOYMENT_MODE>=1, NEXT_PUBLIC_=0, filterProvidersForMode>=1, availableProviders>=1 in route.ts"
        status: pass
      - kind: unit
        ref: "npx vitest run (63 files, 309 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "endpointUrl validated (URL parse + scheme allowlist: https, or http on localhost/127.0.0.1) before persist in PUT"
    verification:
      - kind: other
        ref: "grep gate: new URL >=1 in route.ts; isValidEndpointUrl allowlist returns 400 on violation"
        status: pass
    human_judgment: false
  - id: D3
    description: "Settings dropdown renders availableProviders; OpenRouter/Local first-class with editable prefilled endpoints and free-text models; keyless Local AI saves"
    requirement: "PROV-01"
    verification:
      - kind: other
        ref: "grep gates: getProviderDescriptor>=1, availableProviders>=1, endpointEditable>=1, model placeholders (openai/gpt-4o-mini|llama3.1)>=1"
        status: pass
    human_judgment: true
    rationale: "Dropdown rendering, prefill-on-change, and keyless-save behavior are interactive UI flows best confirmed by a human against the running settings page."
  - id: D4
    description: "All four local literals removed (PROVIDERS, PROVIDER_MODELS, CLI_PROVIDERS, CLI_MAP); codex/GitHub Models labels come from the registry; no 'GitHub Copilot' literal remains"
    requirement: "PROV-05"
    verification:
      - kind: other
        ref: "grep gates: literal-defs=0, 'GitHub Copilot'=0 in ai-settings-page.tsx; npm run type-check exit 0"
        status: pass
    human_judgment: false

# Metrics
duration: 8min
completed: 2026-07-08
status: complete
---

# Phase 22 Plan 06: AI Provider Realignment — Deployment-Mode Gate + Settings UI Summary

**Server-side DEPLOYMENT_MODE gate returns a filtered availableProviders list with endpointUrl SSRF validation, and a registry-driven settings page that makes OpenRouter/Local first-class with editable endpoints, free-text models, keyless Local save, and corrected codex/GitHub Models labels.**

## Performance

- **Duration:** ~8 min
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- GET `/api/settings/ai` now reads `DEPLOYMENT_MODE` server-side and returns `availableProviders = filterProvidersForMode(mode)` — the raw mode string never crosses to the client (D-04), and the "never send the decrypted key" discipline is preserved (only `hasApiKey` stays).
- PUT validates `body.endpointUrl` with `new URL()` + a scheme allowlist (`https:`, or `http:` on `localhost`/`127.0.0.1`) before `updateAISettings`, returning a 400 with the UI-SPEC invalid-endpoint copy (SSRF guard, T-22-17).
- The settings page dropdown now maps over the server-filtered `availableProviders`, so OpenRouter and Local AI appear as first-class options and remote mode hides CLI providers without leaking the mode.
- Endpoint field, model control (free-text for openrouter/local), CLI-vs-key panel, and keyless Local save all derive from registry descriptors (`endpointEditable`, `models`, `isCliProvider`, `requiresApiKey`); the four local literals (`PROVIDERS`, `PROVIDER_MODELS`, `CLI_PROVIDERS`, `CLI_MAP`) were deleted.
- codex reads the real-key-required copy and `github-copilot` renders "GitHub Models" — both sourced from the registry label/cliDescription; the "GitHub Copilot" literal is gone.

## Task Commits

1. **Task 1: Server-side mode filter + availableProviders + endpointUrl validation** - `519d371` (feat)
2. **Task 2: Registry-drive the settings page** - `440b25d` (feat)

## Files Created/Modified
- `src/app/api/settings/ai/route.ts` - Server-side mode read, `availableProviders` in GET payload, `isValidEndpointUrl` SSRF guard in PUT.
- `src/components/ai/ai-settings-page.tsx` - Registry-driven dropdown/endpoint/model/panel; removed four local literals; new markup uses semantic design tokens.

## Decisions Made
- **CLI_STATUS_KEYS retained (minimal, not a provider map):** the `/api/ai/cli-status` endpoint keys its response by short ids (`claude`/`codex`/`gemini`/`github`) that are not part of provider identity. Rather than add this API-shape detail to the registry, a small local `CLI_STATUS_KEYS` record maps provider id → status key; all provider identity/copy still comes from `getProviderDescriptor`.
- **Endpoint placeholder = `descriptor.defaultEndpoint`** so the field self-documents even before the prefill-on-change fires; openai-compat keeps its "leave blank for default" placeholder.
- **Local AI key field is an explicit optional help block**, not a password input, matching UI-SPEC "No API key needed…" copy and guaranteeing Save is never gated on a key.

## Deviations from Plan

None - plan executed exactly as written. (Rules 1–3 not triggered; all acceptance-criteria grep gates and `npm run type-check` passed, full suite green.)

## Issues Encountered
None.

## User Setup Required

Remote (internet-reachable) deployments should set `DEPLOYMENT_MODE=remote` to hide CLI providers from the settings dropdown (D-04). Local use requires no change — the default preserves current behavior (all providers visible).

## Next Phase Readiness
- The client/server pair for D-04 is complete: the server owns the authoritative provider filter and the page renders it.
- OpenRouter/Local routing through openai-compat depends on Plan 04 (chat factory) landing at wave merge; this plan supplies the settings surface for it.
- New/changed markup uses semantic tokens; the pre-existing off-system markup on the settings page was intentionally left un-restyled (scope note per UI review).

## Self-Check: PASSED

- FOUND: src/app/api/settings/ai/route.ts
- FOUND: src/components/ai/ai-settings-page.tsx
- FOUND: .planning/phases/22-ai-provider-realignment/22-06-SUMMARY.md
- FOUND commit 519d371 (Task 1)
- FOUND commit 440b25d (Task 2)

---
*Phase: 22-ai-provider-realignment*
*Completed: 2026-07-08*
