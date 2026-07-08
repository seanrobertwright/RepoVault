# Phase 22: AI Provider Realignment - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-08
**Phase:** 22-ai-provider-realignment
**Areas discussed:** codex-cli disposition, scripts/*.py disposition, gemini-cli ToS posture, local/remote gating, registry refactor scope, current-codebase ToS audit

---

## Current-codebase ToS audit (user-added)

Not a decision — a grounding pass the user explicitly requested (Anthropic/OpenAI/Gemini/GitHub). Findings surfaced as a per-provider table (see CONTEXT `<domain>`/`<decisions>`). Compliant: Anthropic `claude -p`, `openai-compat`+key, GitHub Models. Issues: `scripts/*.py` claude-agent-sdk (violation, PROV-04), codex-cli subscription OAuth (grey, PROV-03), gemini-cli `/api/gemini/chat` proxy (newly-surfaced under-examined path).

**Notes:** The gemini-cli chat proxy was the one genuinely new finding — it contradicts the "never replayed" assumption in the `ai-provider-tos-strategy` memory.

---

## codex-cli disposition (PROV-03)

| Option | Description | Selected |
|--------|-------------|----------|
| Gate to API-key path only | Drop the OAuth refresh path; require a real OPENAI_API_KEY | ✓ |
| Keep OAuth path, detect + degrade | Retain OAuth but warn + surface actionable 401 message | |
| Remove codex-cli entirely | Drop the provider; use openai-compat/OpenRouter instead | |

**User's choice:** Gate to API-key path only
**Notes:** Cleanest ToS posture; the OAuth path likely 401s anyway (subscription ≠ API access).

---

## scripts/*.py disposition (PROV-04)

| Option | Description | Selected |
|--------|-------------|----------|
| Move out of the product repo | Relocate/gitignore the claude-agent-sdk KB tools; RepoVault ships none | ✓ |
| Migrate to `claude -p` | Rewrite to shell to the claude CLI, keep in-repo | |
| Delete entirely | Remove outright | |

**User's choice:** Move out of the product repo
**Notes:** The scripts are standalone personal KB tooling with no import path into `src/`. Removing them from the product repo satisfies "removed or isolated"; the user's private auth choice for that tooling is out of scope.

---

## gemini-cli ToS posture

| Option | Description | Selected |
|--------|-------------|----------|
| Research-flag + local-only posture | Confirm binary-vs-token-replay via research; keep local-only pending | ✓ |
| Treat exactly like codex now | Assume replayed; apply codex disposition immediately | |
| Leave as-is | Out of scope; memory's "compliant" verdict stands | |

**User's choice:** Research-flag + local-only posture
**Notes:** Researcher must confirm whether the python agent shells to the official `gemini` binary or replays the OAuth token. Kept local-only regardless (hidden in remote mode).

---

## Local vs remote gating

| Option | Description | Selected |
|--------|-------------|----------|
| Explicit env mode flag hides them | DEPLOYMENT_MODE=remote hides CLI providers in the dropdown | ✓ |
| Always show, disable with explanation | List all; CLI ones disabled with tooltip | |
| No gating — let them fail | Show everything; CLI providers error at chat time | |

**User's choice:** Explicit env mode flag hides them
**Notes:** Single-user controls the flag per deploy; no dead options in the UI. Default `local` for backward-compat.

---

## Registry refactor scope

| Option | Description | Selected |
|--------|-------------|----------|
| Introduce a lightweight provider registry | Single descriptor list read by factory/dropdown/labels/isConfigured | ✓ |
| Minimal — add 2 entries in-pattern | Edit the existing ~6 hardcoded spots | |

**User's choice:** Introduce a lightweight provider registry
**Notes:** Collapses the 6-spot duplication the scout flagged; the gating, relabel, and 2 new providers all fall out cleanly. Accepted the bigger diff because the phase is literally "make providers first-class."

---

## Claude's Discretion

- Expose the endpoint field for OpenRouter + Local AI (prefilled default, editable).
- Free-text model entry with sensible placeholder defaults for OpenRouter/Local AI (no fixed enum).
- Registry shape/location and depth (keep lightweight, not a plugin system).
- Exact env flag name/default (must preserve current local behavior).

## Deferred Ideas

- Rename the persisted `github-copilot` id → `github-models` (DB migration) — display-only relabel chosen for now.
- Final gemini-cli disposition pending the D-03 research finding.
- A full provider plugin system — future concern only if provider count grows.
