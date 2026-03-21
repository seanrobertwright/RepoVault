# Claude Code OAuth Token Reuse — ToS Analysis

## Verdict: NOT ALLOWED

Using Claude Code CLI OAuth tokens in any application other than Claude Code or Claude.ai violates Anthropic's Consumer Terms of Service, regardless of whether the use is personal, non-commercial, or on the same machine.

## Key Quote

From [Claude Code Legal and Compliance](https://code.claude.com/docs/en/legal-and-compliance):

> "OAuth authentication (used with Free, Pro, and Max plans) is intended exclusively for Claude Code and Claude.ai. Using OAuth tokens obtained through Claude Free, Pro, or Max accounts in **any other product, tool, or service** -- including the Agent SDK -- is not permitted and constitutes a violation of the Consumer Terms of Service."

## What This Means

| Scenario | Allowed? |
|----------|----------|
| Using `claude` CLI directly (including `claude -p` for scripting) | Yes |
| Using Claude.ai web interface | Yes |
| Using API keys from console.anthropic.com in any app | Yes (pay-per-token) |
| Reading OAuth token from `~/.claude/.credentials.json` in a personal app | **No** |
| Reading OAuth token in a commercial product | **No** |
| Using the token via the Agent SDK | **No** |

## Technical Enforcement

- Anthropic blocks non-official clients server-side since January 9, 2026
- Error: "This credential is only authorized for use with Claude Code"
- Account suspension is possible "without prior notice"

## Alternatives for Using Claude in Personal Apps

1. **API keys** from [console.anthropic.com](https://console.anthropic.com) — pay-per-token, works in any app
2. **`claude -p`** subprocess — pipe prompts through the official CLI binary (allowed under Max plan)

## Contrast with Other CLIs

- **OpenAI Codex CLI** — No equivalent restriction found in OpenAI's ToS for personal OAuth token reuse
- **Gemini CLI** — Uses standard Google OAuth; Google's ToS does not prohibit personal reuse of your own OAuth tokens

## Sources

- [Legal and compliance - Claude Code Docs](https://code.claude.com/docs/en/legal-and-compliance)
- [Anthropic Consumer Terms of Service](https://www.anthropic.com/legal/consumer-terms)
- [Anthropic clarifies ban on third-party tool access - The Register](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access/)
- [Claude Code Terms of Service Explained - autonomee.ai](https://autonomee.ai/blog/claude-code-terms-of-service-explained/)
