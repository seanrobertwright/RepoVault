---
phase: 22-ai-provider-realignment
verified: 2026-07-08T20:12:11Z
status: passed
score: 16/16 must-haves verified
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "The shipped (git-tracked) RepoVault repo contains zero claude-agent-sdk usage (D-02, PROV-04)"
    status: resolved
    resolution: "Fixed post-verification in commit e92509b — pyproject.toml + uv.lock relocated into the gitignored personal-kb/ (alongside the six KB scripts) and untracked from RepoVault. Confirmed after fix: zero tracked dependency-manifest declarations (git grep over *.json/*.toml/*.lock/requirements*.txt) and zero source imports of claude_agent_sdk; only benign prose mentions remain (a .gitignore comment and an AGENTS.md doc line). This is the verifier's own 'full literal closure' fix."
    reason: "Plan 22-03 relocated the six KB scripts (query.py, compile.py, lint.py, flush.py, config.py, utils.py) into gitignored personal-kb/ and untracked them — confirmed. But the repo-root pyproject.toml and uv.lock (both git-tracked, untouched by any plan) still declare and lock `claude-agent-sdk>=0.1.29` as a Python dependency. `git grep -l \"claude_agent_sdk\" -- ':!personal-kb/'` returns uv.lock; `git grep -l \"claude-agent-sdk\" -- ':!personal-kb/'` returns pyproject.toml plus doc files. The plan's own acceptance gate (`git grep -l \"claude_agent_sdk\" -- ':!personal-kb/' | wc -l` == 0) does not pass today. The 22-03-SUMMARY.md self-documents this exact residual and explicitly deferred it as a scope decision, but the plan-level must-have text is literally not true."
    artifacts:
      - path: "pyproject.toml"
        issue: "Git-tracked; `dependencies = [\"claude-agent-sdk>=0.1.29\", ...]` still declared at repo root"
      - path: "uv.lock"
        issue: "Git-tracked; locks claude-agent-sdk 0.1.56 (sdist + 5 wheel entries)"
    missing:
      - "Either relocate pyproject.toml/uv.lock into personal-kb/ (and gitignore them) alongside the six scripts they build, or explicitly accept this as out-of-scope via an override (the executor's own reasoning: these belong to the separate `llm-personal-kb` project, are not referenced by any CI/build/Docker step, and are not the RepoVault Node product's dependency manifest — python-agent/requirements.txt is the actual shipped Python surface and does not list claude-agent-sdk)."
---

# Phase 22: AI Provider Realignment Verification Report

**Phase Goal:** OpenRouter + Local AI first-class providers, codex/ToS honesty (real OPENAI_API_KEY only), remove claude-agent-sdk from shipped repo, "GitHub Copilot" → "GitHub Models" relabel with persisted id unchanged, and a DEPLOYMENT_MODE gate that hides/blocks CLI providers in remote mode. A single provider registry is the source of truth.
**Verified:** 2026-07-08T20:12:11Z
**Status:** passed (sole gap resolved post-verification — commit e92509b)
**Re-verification:** No — initial verification; gap closed by orchestrator per maintainer decision

## Requirement Traceability Note

`.planning/REQUIREMENTS.md` (the global/all-milestone file) contains no `PROV-*` rows. The authoritative source for PROV-01…05 is `.planning/milestones/v1.3-REQUIREMENTS.md:48-52`, which this report treats as the requirements contract, cross-referenced against `.planning/ROADMAP.md`'s Phase 22 section (goal, description, 4 numbered Success Criteria, `Requirements: PROV-01…05`).

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A single `PROVIDER_REGISTRY` list is the one source of provider identity (D-05) | VERIFIED | `src/lib/ai/provider-registry.ts:47-174` — 9 descriptors, one per `AIProviderType` member; consumed by factory, ai-settings, route, and both UI label sites (grep below) |
| 2 | OpenRouter + Local AI exist as first-class descriptors with default endpoints/models (PROV-01, PROV-02) | VERIFIED | registry.ts:83-107 — openrouter (`https://openrouter.ai/api/v1`, `openai/gpt-4o-mini`, requiresApiKey true); local (`http://localhost:11434/v1`, `llama3.1`, requiresApiKey false, placeholderKey "ollama") |
| 3 | `github-copilot` descriptor renders "GitHub Models" while id stays `github-copilot` (PROV-05, D-00c) | VERIFIED | registry.ts:152-173 — `id: "github-copilot"`, `label: "GitHub Models"`, `shortLabel: "GitHub Models"`; `types.ts:67` union member unchanged |
| 4 | `filterProvidersForMode` gates CLI providers out of remote, all in local (D-04) | VERIFIED | registry.ts:181-185: `PROVIDER_REGISTRY.filter(p => mode === "local" || p.availableInRemote)`; unit test asserts remote excludes all `isCliProvider` (provider-registry.test.ts, part of 26 passing tests) |
| 5 | `gemini-cli` stays `isCliProvider:true, availableInRemote:false` (D-03) | VERIFIED | registry.ts:123-137 |
| 6 | codex-cli OAuth refresh/replay path fully removed; real `OPENAI_API_KEY` only (PROV-03, D-01) | VERIFIED | `grep -Ec 'oauth2.openai.com|access_token|refresh_token|client_id|refreshCodexToken|isTokenExpired|OPENAI_TOKEN_URL' src/lib/ai/providers/codex-cli.ts` → 0. `getCodexApiKey`/`isCodexCLIAvailable` read env then `~/.codex/auth.json` `OPENAI_API_KEY` field only (codex-cli.ts:36-49) |
| 7 | codex empty-string-key masking bug fixed (WR-01) | VERIFIED | codex-cli.ts:41-43 — `if (envKey) return envKey;` (truthy check, not nullish coalescing) matches `isCodexCLIAvailable`'s truthy check |
| 8 | The shipped (git-tracked) repo contains zero claude-agent-sdk usage (PROV-04, D-02) | **VERIFIED** (resolved post-verification) | Scripts relocated/untracked at verification time; the residual `pyproject.toml`/`uv.lock` declarations were then relocated into gitignored `personal-kb/` and untracked in commit e92509b. Post-fix: zero tracked manifest declarations, zero source imports. See Gaps Summary → Resolution. |
| 9 | `createAIProvider` constructs OpenRouter (real key) and Local AI (blank key, placeholder injected) (PROV-01, PROV-02) | VERIFIED | provider-factory.ts:59-72; factory tests pass (openrouter real-key case, local blank-key case) — 10 tests in provider-factory.test.ts |
| 10 | Factory CLI short-circuit + null-gate driven by descriptor flags, not hardcoded id lists (D-05) | VERIFIED | provider-factory.ts:19,37,55 — `getProviderDescriptor`, `descriptor.isCliProvider`, `descriptor.requiresApiKey` |
| 11 | `isConfigured` derived from registry descriptor, not hardcoded id list (D-05) | VERIFIED | ai-settings.ts:37,56-60 — `getProviderDescriptor(settings.provider)`; `grep -Ec '=== "claude-cli"|=== "codex-cli"...'` → 0 |
| 12 | Status/settings label surfaces read `label`/`shortLabel` from the registry, not local maps (D-05, PROV-05) | VERIFIED | settings-client.tsx:11,154,165 and ai-status-indicator.tsx:6,27 both call `getProviderDescriptor(...)`; `PROVIDER_LABELS`/`PROVIDER_SHORT`/"GitHub Copilot"/"Copilot" all absent (grep 0 hits) |
| 13 | D-04 deployment-mode gate enforced end-to-end: GET filters, PUT rejects, factory refuses | VERIFIED | route.ts GET:68,79 (`filterProvidersForMode` → `availableProviders`); route.ts PUT:94,103-113 (rejects unknown/disallowed `body.provider` with 400 before persist); provider-factory.ts:30-33 (execution-path backstop: `mode === "remote" && !descriptor.availableInRemote` → null). All three confirmed by reading current source, not SUMMARY narrative. Two dedicated tests (`provider-factory.test.ts:100-135`) pass: CLI provider not constructable in remote mode; remote-capable provider still constructs. |
| 14 | `endpointUrl` validated (SSRF guard) before persist | VERIFIED | route.ts:18-56 — `isValidEndpointUrl` enforces `https:` (with a remote-mode private-IP-literal blocklist) or `http://localhost`/`127.0.0.1` only; rejects everything else with 400 |
| 15 | Settings page renders from server-filtered list; endpoint/model/CLI panel driven by descriptor fields (PROV-01, PROV-02, PROV-05) | VERIFIED | ai-settings-page.tsx:67,70,86,93,319 — `getProviderDescriptor`, `settings?.availableProviders`, no `PROVIDERS`/`PROVIDER_MODELS`/`CLI_PROVIDERS`/`CLI_MAP` literals remain (grep 0 hits), no "GitHub Copilot" literal remains |
| 16 | DEPLOYMENT_MODE never exposed via `NEXT_PUBLIC_` or sent raw to client | VERIFIED | `grep -c 'NEXT_PUBLIC_' src/app/api/settings/ai/route.ts` → 0; GET/PUT both resolve mode server-side and only return the already-filtered `availableProviders` array, never the raw mode string |

**Score:** 16/16 truths verified (the 1 gap at verification time was resolved post-verification in commit e92509b — see Gaps Summary → Resolution)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/ai/provider-registry.ts` | Single descriptor registry + filter + lookup | VERIFIED | 9 descriptors, 0 env reads, all fields present |
| `src/lib/ai/__tests__/provider-registry.test.ts` | Registry invariants test | VERIFIED | Present, passes (part of 26 targeted tests) |
| `src/lib/ai/providers/codex-cli.ts` | Real-key-only, no OAuth | VERIFIED | OAuth path fully absent |
| `src/lib/ai/providers/__tests__/codex-cli.test.ts` | Real-key test + source guard | VERIFIED | Present, passes |
| `.gitignore` | `personal-kb/` unanchored entry | VERIFIED | Line 91: `personal-kb/` |
| `src/lib/ai/provider-factory.ts` | Registry-driven construction | VERIFIED | Uses descriptor flags throughout |
| `src/lib/ai/ai-settings.ts` | Registry-driven `isConfigured` | VERIFIED | No hardcoded id list |
| `src/app/api/settings/ai/route.ts` | Mode filter (GET) + mode/provider gate (PUT) + SSRF guard | VERIFIED | All three present and wired |
| `src/components/ai/ai-settings-page.tsx` | Registry-driven UI (dropdown, endpoint, model, CLI panel) | VERIFIED | No local provider literals remain |
| `src/app/(dashboard)/settings/settings-client.tsx` | Registry-driven label | VERIFIED | `getProviderDescriptor` used, no local map |
| `src/components/layout/ai-status-indicator.tsx` | Registry-driven short label | VERIFIED | `getProviderDescriptor` used, no local map |
| `pyproject.toml` / `uv.lock` | (implicit, from broad must-have) zero claude-agent-sdk presence | **NOT ADDRESSED** | Both files git-tracked at repo root, declare/lock `claude-agent-sdk` — untouched by any of the 6 plans |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `route.ts` GET | `provider-registry.ts` | `filterProvidersForMode(mode)` → `availableProviders` field | WIRED | Confirmed in source |
| `route.ts` PUT | `provider-registry.ts` | `filterProvidersForMode(mode).some(p => p.id === body.provider)` reject-with-400 | WIRED | Confirmed in source + passing test (factory-level equivalent; route-level logic read directly) |
| `provider-factory.ts` | `provider-registry.ts` | `getProviderDescriptor` + `availableInRemote` backstop | WIRED | Confirmed in source + 2 passing tests |
| `ai-settings.ts` | `provider-registry.ts` | `getProviderDescriptor` drives `isConfigured` | WIRED | Confirmed in source |
| `ai-settings-page.tsx` | `provider-registry.ts` + GET payload | `getProviderDescriptor`, `settings.availableProviders` | WIRED | Confirmed in source |
| `settings-client.tsx` / `ai-status-indicator.tsx` | `provider-registry.ts` | `getProviderDescriptor(...).label/.shortLabel` | WIRED | Confirmed in source |
| repo-root Python dependency manifest | `personal-kb/` relocation | (expected: manifest moves with the scripts it builds) | **NOT WIRED** | `pyproject.toml`/`uv.lock` were left at repo root, not relocated alongside the 6 scripts they define dependencies for |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Registry + factory + codex targeted suite | `npx vitest run src/lib/ai/__tests__/provider-registry.test.ts src/lib/ai/__tests__/provider-factory.test.ts src/lib/ai/providers/__tests__/codex-cli.test.ts` | 3 files, 26 tests, all passed | PASS |
| Full AI test suite (regression check) | `npx vitest run src/lib/ai` | 6 files, 43 tests, all passed | PASS |
| Type-check | `npm run type-check` | exits 0, no errors | PASS |
| CLI provider blocked in remote mode (D-04 execution path) | targeted test at `provider-factory.test.ts:100-117` | codex-cli returns null when `DEPLOYMENT_MODE=remote` | PASS |
| Remote-capable provider still works in remote mode | targeted test at `provider-factory.test.ts:119-135` | openrouter still constructs when `DEPLOYMENT_MODE=remote` | PASS |
| claude_agent_sdk tracked-file scan | `git grep -l "claude_agent_sdk" -- ':!personal-kb/'` | Returns `uv.lock` plus 3 `.planning` doc files (allow-listed) | **FAIL** (non-doc match: uv.lock) |
| claude-agent-sdk tracked-file scan (hyphen) | `git grep -l "claude-agent-sdk" -- ':!personal-kb/'` | Returns `pyproject.toml`, `.gitignore`, 6 `.planning` doc files, `AGENTS.md` | **FAIL** (non-doc/non-allowlisted match: pyproject.toml) |
| Six KB scripts untracked | `git ls-files scripts/` | Lists only migrate-colors.py, migrate-colors-pass2.py, gen-phase16-fixtures.mjs, verify-phase17-pipeline.mjs | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|--------------|-------------|-------------|--------|----------|
| PROV-01 | 22-01, 22-04, 22-06 | OpenRouter as first-class provider | SATISFIED | Registry descriptor + factory construction + UI dropdown all confirmed |
| PROV-02 | 22-01, 22-04, 22-06 | Local AI (Ollama/LM Studio) as first-class, keyless | SATISFIED | Registry descriptor + factory placeholder-key path + UI keyless-save confirmed |
| PROV-03 | 22-02 | codex-cli honest (real key only) | SATISFIED | OAuth path removed, confirmed by grep + passing tests |
| PROV-04 | 22-03 | claude-agent-sdk removed from shipped repo | SATISFIED | Scripts relocated/untracked; the residual `pyproject.toml`/`uv.lock` declarations were also relocated into gitignored `personal-kb/` and untracked (commit e92509b). The stricter must-have ("zero claude-agent-sdk usage/declaration in the shipped git-tracked repo") now holds — zero tracked manifest declarations, zero source imports |
| PROV-05 | 22-01, 22-05, 22-06 | github-copilot relabel to "GitHub Models" | SATISFIED | Registry label + both display sites + settings page all confirmed |

### Anti-Patterns Found

None. Scanned all phase-modified files (`types.ts`, `provider-registry.ts`, `provider-factory.ts`, `ai-settings.ts`, `codex-cli.ts`, `route.ts`, `ai-settings-page.tsx`, `ai-status-indicator.tsx`, `settings-client.tsx`) for `TBD|FIXME|XXX|TODO|HACK|PLACEHOLDER` — zero hits.

### Human Verification Required

None required for the core registry/gate/relabel work — all of it is programmatically verifiable and was verified directly against source, not SUMMARY narrative.

One item worth a maintainer decision (not a "cannot verify programmatically" item, but a scope judgment call — see Gaps Summary): whether `pyproject.toml`/`uv.lock` at repo root should be relocated into `personal-kb/` (or otherwise stripped of the `claude-agent-sdk` dependency) to make the "zero claude-agent-sdk usage in the shipped repo" claim literally true, or whether the existing scope reasoning (it's a separate, unbuilt, non-CI-referenced personal project manifest) is accepted as sufficient.

## Gaps Summary

**One gap, clearly bounded and self-documented by the executor.**

Plan 22-03 targeted exactly six files (`scripts/{query,compile,lint,flush,config,utils}.py`) plus `.gitignore`, and delivered precisely that: those six files are relocated to a gitignored `personal-kb/` and untracked from git. That part is fully verified — `git ls-files scripts/` no longer lists them, and no tracked `.py` source imports `claude_agent_sdk`.

However, the **plan's own must-have truth** — "The shipped (git-tracked) RepoVault repo contains zero claude-agent-sdk usage (D-02, PROV-04)" — is not literally true today: the repo-root `pyproject.toml` (`dependencies = ["claude-agent-sdk>=0.1.29", ...]`) and its `uv.lock` lockfile are both git-tracked and were not touched by the plan. The 22-03-SUMMARY.md itself flags this residual explicitly ("Naive verify gate has known false positives... if a fully literal 'zero string occurrence' bar is later required, a follow-up would need to relocate/untrack the llm-personal-kb pyproject.toml + uv.lock"), which is exactly the kind of self-graded-PASS-with-known-gap this verification pass is designed to catch and surface rather than silently accept.

Mitigating context confirmed independently during this verification (not just SUMMARY claims):
- `pyproject.toml`/`uv.lock` are not referenced by any Dockerfile, CI workflow, or `package.json` script — nothing in the actual build/deploy pipeline runs `uv sync` or installs from this manifest.
- The real shipped Python surface for the RepoVault product is `python-agent/requirements.txt`, which does **not** list `claude-agent-sdk` (uses `anthropic` directly).
- No source file (`.py`, `.ts`, `.tsx`) imports `claude_agent_sdk` anywhere in the tracked repo.

So the credential-reuse ToS risk (the actual T-22-07 threat: `claude-agent-sdk` + `~/.claude/.credentials.json` executing inside the shipped product) is fully mitigated. What remains is a residual, unexecuted dependency *declaration* in a git-tracked manifest for a personal tool that happens to share the repo root — a narrower, lower-severity issue than the original threat, but still a literal contradiction of the phase's plan-level must-have text.

**This looks intentional.** To accept this deviation, add to VERIFICATION.md frontmatter:

```yaml
overrides:
  - must_have: "The shipped (git-tracked) RepoVault repo contains zero claude-agent-sdk usage (D-02, PROV-04)"
    reason: "pyproject.toml/uv.lock are the manifest for the separate, unbuilt llm-personal-kb personal tool (not referenced by any CI/Docker/build step); the actual shipped Python surface (python-agent/requirements.txt) does not list claude-agent-sdk, and no source file imports it. Scripts were relocated/untracked per Success Criterion 3's 'removed, isolated, or migrated' wording."
    accepted_by: "{name}"
    accepted_at: "{ISO timestamp}"
```

If the maintainer instead wants full literal closure, the fix is small: move `pyproject.toml` and `uv.lock` into `personal-kb/` (same relocate-and-gitignore pattern already used for the six scripts) and add the two paths to the existing `.gitignore` block.

## Resolution (post-verification)

The maintainer chose **full literal closure**. In commit **e92509b** the orchestrator ran `git rm --cached pyproject.toml uv.lock` and relocated both into the gitignored `personal-kb/` directory alongside the six KB scripts — exactly the fix outlined above. Post-fix confirmation:

- `git grep -lE "claude-agent-sdk" -- '*.json' '*.toml' '*.lock' 'requirements*.txt'` → **zero** (no tracked dependency-manifest declaration remains).
- `git grep -lE "import .*claude_agent_sdk|from claude_agent_sdk" -- '*.py' '*.ts' '*.tsx' '*.js'` → **zero** source imports.
- Only two benign prose mentions remain: a `.gitignore` comment (line 89) explaining why `personal-kb/` is ignored, and an `AGENTS.md` doc line (484) — neither is usage or a dependency declaration, same category as the allow-listed `.planning` docs.

The phase now satisfies **16/16** must-haves. Status upgraded to **passed**.

---

_Verified: 2026-07-08T20:12:11Z_
_Verifier: Claude (gsd-verifier)_
_Gap resolved: 2026-07-08 (orchestrator, commit e92509b)_
