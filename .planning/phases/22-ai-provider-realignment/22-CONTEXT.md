# Phase 22: AI Provider Realignment - Context

**Gathered:** 2026-07-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Make RepoVault's AI provider configuration **ToS-clean and host-independent** so the app can run remotely (tailnet/VPS, single-user) with a compliant BYO provider. Specifically: surface OpenRouter and Local AI (Ollama) as first-class provider options on the existing `openai-compat` adapter, make `codex-cli` honest about the ChatGPT-subscription limitation, isolate the `claude-agent-sdk` scripts that violate Anthropic's ToS, and relabel `github-copilot` → "GitHub Models."

**This phase does NOT** add new AI features, change classification/embedding behavior, alter the chat UX beyond the provider dropdown/config surface, or touch the sync/graph pipeline.

</domain>

<decisions>
## Implementation Decisions

### Locked upstream (carried forward — not re-discussed)
- **D-00a:** OpenRouter + Local AI are first-class options built on the existing `openai-compat` adapter — **no new adapter code** (`openai-compat.ts:14` already accepts a `baseURL` + key). Default endpoints: OpenRouter `https://openrouter.ai/api/v1`, Local AI/Ollama `http://localhost:11434/v1`. (memory `ai-provider-tos-strategy`)
- **D-00b:** Dual-mode: CLI providers for local use; API-key / OpenRouter / Local AI for remote. (memory `scope-single-user-remote`)
- **D-00c:** `github-copilot` → "GitHub Models" is a **display-only** relabel. The persisted provider **id stays `github-copilot`** (no DB migration). It already targets the GitHub Models Azure endpoint (`github-copilot.ts:8`), so the label is simply corrected to reality (PROV-05).

### codex-cli disposition (PROV-03)
- **D-01:** **Gate `codex-cli` to the real-API-key path only.** Remove the subscription-OAuth refresh path (`codex-cli.ts:40-107`, `oauth2.openai.com/token`, hardcoded `client_id`). It authenticates only from `OPENAI_API_KEY` (env) or the `OPENAI_API_KEY` field in `~/.codex/auth.json` — never the `tokens.access_token` OAuth path. The provider is relabeled/messaged to make clear it requires a real OpenAI API key.

### scripts/*.py disposition (PROV-04)
- **D-02:** **Move the `claude-agent-sdk` KB scripts out of the product repo.** `scripts/query.py`, `compile.py`, `lint.py`, `flush.py` are standalone personal knowledge-base tooling with no import path into `src/` or the Next.js app — RepoVault must ship **zero** `claude-agent-sdk` usage. Relocate them (separate location and/or gitignore); the user's private auth choice for that tooling is out of RepoVault's scope. Satisfies PROV-04's "removed or isolated."

### gemini-cli ToS posture
- **D-03:** **Research-flag + local-only.** The `gemini-cli` provider proxies to the python agent's `/api/gemini/chat` (`gemini-cli.ts:12,41`). This contradicts the memory's "token status-checked, never replayed" assumption — a *chat* proxy implies the Gemini OAuth token may be replayed for completions (same grey class as codex). The researcher MUST confirm whether the agent shells to the official `gemini` binary or replays the token to a Google endpoint. **Regardless:** keep `gemini-cli` as a local-only CLI provider (hidden in remote mode per D-04). Removal/relabeling decided after research confirms behavior.

### Local vs remote gating
- **D-04:** **Explicit deployment-mode env flag** (e.g. `DEPLOYMENT_MODE=remote`, default `local` for backward-compat). In remote mode the provider dropdown lists only non-CLI providers (Anthropic-key, `openai-compat`, OpenRouter, Local AI); CLI providers (`claude-cli`, `codex-cli`, `gemini-cli`, `github-copilot`/GitHub Models) are **hidden**, not shown-disabled. The user controls the flag per deploy.

### Registry refactor scope
- **D-05:** **Introduce a lightweight provider registry** — a single provider-descriptor list (fields: `id`, `label`, `defaultEndpoint`, `defaultModel`, `authType`, `isCliProvider`, `availableInRemote`) that the factory, Settings dropdown, label maps, and `isConfigured` all read from. This collapses the ~6-spot duplication the scout flagged (type union, factory switch, `PROVIDERS`, `PROVIDER_MODELS`, two label maps, `isConfigured`) and makes the gating (D-04), the relabel (D-00c), and the two new providers (D-00a) fall out cleanly. Bigger diff than minimal, accepted because this phase is literally "make providers first-class."

### Claude's Discretion
- **Endpoint field exposure:** currently gated to `openai-compat` only (`ai-settings-page.tsx:149`). Expose the endpoint field for OpenRouter + Local AI too, prefilled with the default endpoint from the registry but editable.
- **Model handling for OpenRouter / Local AI:** free-text model entry with a sensible placeholder/default from the registry (OpenRouter and Ollama both have large/variable model catalogs — no fixed enum). Exact default model strings are the planner's/researcher's call.
- **Registry shape/location and how much of `isConfigured`/factory to route through it** — keep it "lightweight," not an over-engineered plugin system.
- **Exact env flag name and default** (`DEPLOYMENT_MODE` vs similar) and where it's read — planner's call, as long as it defaults to preserving current local behavior.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & scope
- `.planning/milestones/v1.3-REQUIREMENTS.md` — PROV-01..05 requirement text (the authoritative list)
- `.planning/ROADMAP.md` §"Phase 22: AI Provider Realignment" — goal, description, 4 success criteria
- `.planning/milestones/v1.3-ROADMAP.md` — milestone framing

### ToS analysis (source of truth for provider decisions)
- Repo file `Claude Code ToS.md` — the Anthropic ToS analysis the user authored; basis for the `claude-agent-sdk` violation call (PROV-04)
- User memory `ai-provider-tos-strategy` — per-provider verdicts (Anthropic/OpenAI/Google/GitHub), the dual-mode decision, codex/OpenRouter/Local AI rationale
- User memory `scope-single-user-remote` — single-user-but-internet-reachable threat model; why remote is forced to BYO-key

### Code touchpoints referenced during discussion
- `src/lib/ai/providers/openai-compat.ts:14` — the adapter OpenRouter + Local AI build on (`baseURL` already supported)
- `src/lib/ai/providers/codex-cli.ts:40-107,128` — OAuth refresh path to remove; `api.openai.com/v1` endpoint
- `src/lib/ai/providers/gemini-cli.ts:12,41` — `/api/gemini/chat` proxy to verify (D-03)
- `src/lib/ai/provider-factory.ts:16-49` — provider switch (registry source #2)
- `src/lib/ai/types.ts:65-79` — `AIProviderType` union + `AIProviderConfig` shape
- `src/components/ai/ai-settings-page.tsx:6-26,82-162,273-297` — `PROVIDERS`, `PROVIDER_MODELS`, `CLI_PROVIDERS`, `CLI_MAP`, dropdown + endpoint field
- `src/app/(dashboard)/settings/settings-client.tsx:94-102` — `PROVIDER_LABELS`
- `src/components/layout/ai-status-indicator.tsx:17-24` — `PROVIDER_SHORT` labels
- `src/lib/ai/ai-settings.ts:39-44` — `isConfigured` logic; single-row `AISettings` (id=1) persistence
- `prisma/schema.prisma:332-340` — `AISettings` table
- `python-agent/main.py:274-289,310+` — codex status/login mirror; `/api/gemini/chat`
- `scripts/query.py`, `scripts/compile.py`, `scripts/lint.py`, `scripts/flush.py` — the `claude-agent-sdk` KB tools to relocate (PROV-04)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `openai-compat.ts` (`createOpenAICompatProvider(apiKey, model, baseURL?)`) — already does custom-endpoint + key + streaming + tool-use. OpenRouter and Local AI need **only** registry entries + default endpoint/model, no adapter changes.
- `AISettings` single-row table + `encryption.ts` (API keys encrypted at rest via `AI_ENCRYPTION_KEY`) — new providers reuse the same persistence and encryption unchanged.
- `provider-factory.test.ts` — existing factory test to extend for the new registry-driven entries.

### Established Patterns
- **No provider registry exists** — provider identity is duplicated across ~6 hardcoded spots. D-05 replaces this with a single descriptor list; every downstream reader (factory, dropdown, labels, `isConfigured`, gating) should consume it.
- CLI/OAuth providers are constructed **without** an API key (factory short-circuits at `:16-31`); only `anthropic` and `openai-compat` require `config.apiKey`. Registry `authType`/`isCliProvider` must preserve this.
- `github-copilot` is already `openai-compat` under the hood (`github-copilot.ts:22`) pointed at the GitHub Models endpoint — reinforces that the relabel is display-only.

### Integration Points
- Settings dropdown (`ai-settings-page.tsx`) + endpoint field gating — where the new registry surfaces to the user and where the remote-mode filter (D-04) applies.
- `provider-factory.ts` — where the registry drives adapter construction.
- Deployment-mode flag read point (D-04) — new; must default to preserving current local behavior.

</code_context>

<specifics>
## Specific Ideas

- User explicitly wanted a broad ToS audit of the current codebase (Anthropic/OpenAI/Gemini/GitHub), not just the PROV items — captured in the decision table above. The one previously-unexamined path is `gemini-cli`'s chat proxy (D-03).
- User cares about ToS compliance as a first-order concern (they authored the `Claude Code ToS.md` analysis) — decisions favor the cleanest compliant posture even at some convenience cost (e.g. dropping the codex OAuth path entirely rather than papering over it).

</specifics>

<deferred>
## Deferred Ideas

- **Rename the persisted `github-copilot` provider id** to something like `github-models` (would require a DB migration of the `AISettings.provider` value). Deferred — display-only relabel chosen for this phase (D-00c).
- **Final gemini-cli disposition** (remove vs relabel vs keep) pending the D-03 research finding — if the token is confirmed replayed, revisit in a follow-up or fold into this phase's execution once confirmed.
- **A full provider "plugin" system** (dynamic registration, per-provider capability flags beyond the registry fields) — the registry here is intentionally lightweight; a richer abstraction is a future concern only if provider count grows.

</deferred>

---

*Phase: 22-ai-provider-realignment*
*Context gathered: 2026-07-08*
