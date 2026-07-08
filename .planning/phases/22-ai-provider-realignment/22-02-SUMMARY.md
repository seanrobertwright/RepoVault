---
phase: 22-ai-provider-realignment
plan: 02
subsystem: ai
tags: [openai, codex, oauth-removal, provider, tos-compliance, vitest]

# Dependency graph
requires:
  - phase: 22-ai-provider-realignment
    provides: PROVIDER_REGISTRY descriptor array + AIProviderType union (22-01)
provides:
  - codex-cli.ts resolves a real OPENAI_API_KEY only (env or ~/.codex/auth.json)
  - ChatGPT-subscription OAuth refresh/replay path fully deleted from codex-cli.ts
  - source-guard test permanently blocking reintroduction of the OAuth replay path
affects: [ai-provider-realignment, provider-factory, remote-hardening]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Concatenated-substring source-guard test: banned literals assembled at runtime so the guard file keeps the target's grep gate clean"
    - "vi.mock('fs/promises') to make the auth.json resolution branch deterministic regardless of the developer's real ~/.codex/auth.json"

key-files:
  created:
    - src/lib/ai/providers/__tests__/codex-cli.test.ts
  modified:
    - src/lib/ai/providers/codex-cli.ts

key-decisions:
  - "getCodexApiKey replaces getCodexAccessToken: env OPENAI_API_KEY -> auth.json OPENAI_API_KEY -> null; no token branch"
  - "CodexAuth interface reduced to { OPENAI_API_KEY } only; the tokens block is no longer parsed or typed so it can never be forwarded"
  - "getFreshClient error now names the real-key requirement and states ChatGPT subscription tokens are unsupported (UI-SPEC:155)"
  - "Source-guard test builds banned substrings by concatenation so it does not itself trip the codex-cli grep gate"

patterns-established:
  - "Deleting a ToS-violating credential-reuse path is enforced by BOTH a source grep gate (0 matches) and a runtime source-guard test"

requirements-completed: [PROV-03]

coverage:
  - id: D1
    description: "codex-cli authenticates ONLY from a real OPENAI_API_KEY (env var or ~/.codex/auth.json OPENAI_API_KEY field); no OAuth token fallback"
    requirement: "PROV-03"
    verification:
      - kind: unit
        ref: "src/lib/ai/providers/__tests__/codex-cli.test.ts#is true when a real OPENAI_API_KEY env var is set"
        status: pass
      - kind: unit
        ref: "src/lib/ai/providers/__tests__/codex-cli.test.ts#is false when env is unset and no auth.json key is resolvable"
        status: pass
    human_judgment: false
  - id: D2
    description: "The ChatGPT-subscription OAuth refresh/replay path is entirely removed from codex-cli.ts (host, access/refresh token fields, client_id, refresh helpers)"
    requirement: "PROV-03"
    verification:
      - kind: unit
        ref: "src/lib/ai/providers/__tests__/codex-cli.test.ts#does not reference the OpenAI OAuth token endpoint host"
        status: pass
      - kind: other
        ref: "grep -Ec 'oauth2.openai.com|access_token|refresh_token|client_id' src/lib/ai/providers/codex-cli.ts == 0"
        status: pass
    human_judgment: false
  - id: D3
    description: "When no real key is present, codex signals a clear real-key-required error naming the ChatGPT-subscription limitation"
    requirement: "PROV-03"
    verification:
      - kind: unit
        ref: "src/lib/ai/providers/codex-cli.ts getFreshClient throws named error; type-check exit 0"
        status: pass
    human_judgment: false

# Metrics
duration: 7min
completed: 2026-07-08
status: complete
---

# Phase 22 Plan 02: Codex Real-Key-Only Realignment Summary

**Deleted the ChatGPT-subscription OAuth refresh-and-replay path from codex-cli.ts, leaving a single real-OPENAI_API_KEY branch (env or ~/.codex/auth.json), and locked it down with a source-guard test plus grep gate.**

## Performance

- **Duration:** ~7 min
- **Completed:** 2026-07-08
- **Tasks:** 2
- **Files modified:** 2 (1 modified, 1 created)

## Accomplishments
- Removed `OPENAI_TOKEN_URL`, `refreshCodexToken` (with its hardcoded OAuth client id), `isTokenExpired`, and the `tokens` block of `CodexAuth` — the entire ToS-violating token-replay path (T-22-04).
- Replaced `getCodexAccessToken` with `getCodexApiKey` (env → auth.json `OPENAI_API_KEY` → null); `isCodexCLIAvailable` now returns true only when a real key is resolvable — no token fallback (T-22-05).
- `getFreshClient` now throws a clear "requires a real OPENAI_API_KEY … ChatGPT subscription tokens are not supported" error instead of replaying a doomed token (T-22-06, UI-SPEC:155).
- New `codex-cli.test.ts`: 7 passing tests covering real-key-only availability behavior and a source guard that fails if the OAuth host/access/refresh fields reappear.

## Task Commits

Each task was committed atomically:

1. **Task 1: Delete the codex OAuth refresh/replay path; keep real-key only** - `cd772e1` (fix)
2. **Task 2: Test codex real-key-only behavior + source grep gate** - `b1fc4ad` (test)

## Files Created/Modified
- `src/lib/ai/providers/codex-cli.ts` - Removed OAuth refresh/replay logic; reduced `CodexAuth` to `{ OPENAI_API_KEY }`; added `getCodexApiKey`; clarified not-authenticated error. (16 insertions, 81 deletions)
- `src/lib/ai/providers/__tests__/codex-cli.test.ts` - New; real-key-only behavior tests + concatenated-substring source guard.

## Decisions Made
- `getCodexApiKey` collapses the resolution to `process.env.OPENAI_API_KEY ?? (await readCodexAuth())?.OPENAI_API_KEY ?? null` — matches the RESEARCH:278-282 target shape.
- `CodexAuth` reduced to just `{ OPENAI_API_KEY: string | null }` (dropped `tokens` and `last_refresh`), so the token block is never parsed or typed — the strongest form of T-22-05 mitigation.
- Removed the now-unused `writeFile` import (only `refreshCodexToken` wrote back the refreshed token).
- Source-guard test assembles banned literals (`oauth2.openai.com`, `access_token`, `refresh_token`) by string concatenation so the test file itself does not embed them verbatim and cannot false-trip codex-cli's grep gate.
- Test mocks `fs/promises` `readFile` so the auth.json branch is deterministic regardless of the developer's real `~/.codex/auth.json`.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. Type-check passed clean after the removal (no dangling references to removed symbols); the vitest run passed 7/7 on first execution.

## User Setup Required
None - no external service configuration required. (Users who previously relied on a ChatGPT subscription token for codex must now set a real `OPENAI_API_KEY`; this is the intended PROV-03 behavior, surfaced via the new error message.)

## Next Phase Readiness
- codex-cli is now ToS-honest and consistent with the 22-01 registry direction; ready for the remaining Wave/registry-consumer plans.
- Grep gate (`oauth2.openai.com|access_token|refresh_token|client_id` == 0) and the source-guard test permanently prevent regression.

---
*Phase: 22-ai-provider-realignment*
*Completed: 2026-07-08*

## Self-Check: PASSED

All created/modified files present on disk; both task commits (cd772e1, b1fc4ad) present in git history.
