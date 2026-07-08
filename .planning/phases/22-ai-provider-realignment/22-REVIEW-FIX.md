---
phase: 22-ai-provider-realignment
fixed_at: 2026-07-08T16:03:00Z
review_path: .planning/phases/22-ai-provider-realignment/22-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 22: Code Review Fix Report

**Fixed at:** 2026-07-08T16:03:00Z
**Source review:** .planning/phases/22-ai-provider-realignment/22-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (1 Critical + 5 Warning; Info findings out of scope)
- Fixed: 6
- Skipped: 0

All fixes were verified with `npm run type-check` (clean) and the relevant
Vitest suites. A final full AI-suite run passed 53/53 tests across 9 files.

## Fixed Issues

### CR-01: Deployment-mode gate is UI-only — CLI providers remain usable in remote mode via direct PUT

**Files modified:** `src/app/api/settings/ai/route.ts`, `src/lib/ai/provider-factory.ts`, `src/lib/ai/__tests__/provider-factory.test.ts`
**Commit:** da4b923
**Applied fix:** Enforced the deployment-mode gate on both the WRITE and
EXECUTION paths, not just the GET dropdown.
- **PUT handler** (`route.ts`): resolves `DEPLOYMENT_MODE` server-side and
  rejects (400) any `body.provider` not present in
  `filterProvidersForMode(mode)`. Because that filtered list only contains known
  registry descriptors, this also rejects arbitrary/unknown provider ids
  (covers the provider-validation half of WR-03 and IN-03).
- **Factory** (`provider-factory.ts`): added a defense-in-depth backstop —
  after resolving the descriptor, if `mode === "remote" && !descriptor.availableInRemote`
  it returns `null` before any host-credential lookup, so a stale DB row cannot
  activate a CLI provider after a local→remote redeploy.
- **Tests:** added two factory tests — a CLI provider (`codex-cli`) is not
  constructable in remote mode, and a remote-capable provider (`openrouter`)
  still is. Existing 8 factory tests remain green (10 total).

### WR-01: Empty-string `OPENAI_API_KEY` masks a valid `auth.json` key

**Files modified:** `src/lib/ai/providers/codex-cli.ts`
**Commit:** 33e2786
**Applied fix:** Rewrote `getCodexApiKey` to treat an empty string as absent
(`if (envKey) return envKey; return (await readCodexAuth())?.OPENAI_API_KEY || null;`)
so it agrees with `isCodexCLIAvailable`'s truthy semantics. `OPENAI_API_KEY=""`
now correctly falls through to `~/.codex/auth.json`. The existing codex-cli
auth tests (7) remain green.

### WR-02: Null dereference crash in AI settings page when the settings fetch errors

**Files modified:** `src/components/ai/ai-settings-page.tsx`
**Commit:** f244f7f
**Applied fix:** Extended the early return from `if (isLoading)` to
`if (isLoading || !settings)`. On a fetch error (`isLoading=false`,
`settings=undefined`) the component now short-circuits before reaching the
non-optional `settings.hasApiKey` dereferences that previously white-screened
the page.

### WR-03: SSRF guard permits HTTPS to any host; write path does not validate `provider`

**Files modified:** `src/app/api/settings/ai/route.ts`
**Commit:** 2826d60
**Applied fix:** Made `isValidEndpointUrl(value, mode)` mode-aware and added an
`isPrivateHost` helper. In `remote` mode, `https:` URLs whose host is a
private/loopback/link-local IP literal (`127.x`, `10.x`, `192.168.x`,
`172.16–31.x`, `169.254.x`, `localhost`, `::1`, `0.0.0.0`) are rejected; local
mode still allows them (LAN inference servers). The provider-validation half of
this finding was already delivered in CR-01's PUT gate.
**Note (partial hardening):** This is a literal-only check — DNS-name SSRF
targets (`https://internal-svc`) remain reachable, as the reviewer acknowledged
("given single-user scope the impact is bounded"). Full DNS-resolution-based
blocking was intentionally not added to keep the guard synchronous and avoid
breaking legitimate local use; the residual surface is bounded by this
milestone's single-user scope.

### WR-04: Intermediate tool-call rounds' token usage is never emitted

**Files modified:** `src/lib/ai/providers/codex-cli.ts`
**Commit:** 23c9c76
**Applied fix:** In `streamChatWithTools`, added `totalInputTokens` /
`totalOutputTokens` running totals across all rounds. Each round now captures
`chunk.usage` (with `?? 0` defensiveness) and folds it into the totals after
the round's stream drains — including tool-call rounds whose usage was
previously discarded. The terminal `done` chunk emits the cumulative total.
Removing the mid-stream `done`/`return` also fixes the latent ordering bug where
a `usage` chunk arriving before the `tool_calls` delta could abort the tool loop.
**Requires human verification:** This is a semantic/accounting change. Type-check
and the codex-cli suite pass, but no unit test currently exercises the
multi-round streaming usage path, so the developer should confirm the cumulative
totals fold correctly against a real multi-round tool conversation before
relying on the daily-cap accounting.

### WR-05: Unguarded `JSON.parse(settings.features)` can 500 the settings GET

**Files modified:** `src/lib/ai/ai-settings.ts`
**Commit:** 22d6ecc
**Applied fix:** Wrapped the features parse in try/catch —
`features = settings.features ? JSON.parse(settings.features) : {}`, defaulting
to `{}` on any failure — so an empty/null/corrupted `features` column degrades
gracefully instead of throwing an unhandled 500 out of the GET handler.

## Skipped Issues

None — all in-scope findings were fixed.

The 3 Info findings (IN-01 `window.open` `noopener`, IN-02 `as`-casting of usage
records, IN-03 arbitrary provider/endpoint persistence) were out of the
`critical_warning` fix scope. IN-03's core concern (provider validation on the
write path) was nonetheless resolved as a side effect of CR-01.

---

_Fixed: 2026-07-08T16:03:00Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
