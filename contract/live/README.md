# Live check

Checks the Rust server against the real GitHub and the real AI services, with your own token and keys. The contract suite stands in for both with stubs, so only this check shows that GitHub's API, each provider's API and its default model still answer as the server expects. Run it before each release. CI never runs it, because it needs your credentials.

## Run it

```bash
LIVE_GITHUB_TOKEN="$(gh auth token)" ANTHROPIC_API_KEY=... npm run check:live
```

It builds the Rust server into `target/debug`, starts it on an empty data folder, and signs in the GitHub account that owns the token. What the server printed is in `contract/live-server.log`.

| Variable | Value |
|---|---|
| `LIVE_GITHUB_TOKEN` | Required. A GitHub token. The check only reads with it: it stars, forks and changes nothing. |
| `LIVE_GITHUB_REPO` | The public repo to import, read and sync, as `owner/name`. `octocat/Hello-World` by default, because it's small. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY` | The AI keys. `GOOGLE_GENERATIVE_AI_API_KEY` works for Gemini too. The server never gets them from its environment: the check saves each one as the user's own key, as Settings → AI does. |
| `LIVE_AI_PROVIDERS` | The providers to check, separated by commas: `anthropic`, `openai-compat`, `openrouter`, `gemini`, `claude-cli`, `codex-cli` and `github-copilot`. By default, those whose keys are set. List the ones that run a program to check them too. |
| `LIVE_SKIP_BUILD` | `1` starts the server already in `target/debug`. |

It refuses to start without a GitHub token, or without an AI provider to check.

## What it checks

1. **GitHub:** it imports the repo, reads its README and your notifications, and syncs the repo's commits, which uses both the REST and the GraphQL API.
2. **AI:** for each provider, it saves the provider with its default model, then asks for a one-word answer through `POST /api/ai/chat`. A provider that runs a program must be ready, as Settings → AI shows it. The server runs `claude`, `codex` and `gh` in your own home folder, so they use your sign-ins, and the allowlist has only you, so that they may run.
3. **Classifying commits:** it classifies the synced repo's commits with Claude, through `claude` if it's ready, or else with `ANTHROPIC_API_KEY`. One of the two is needed.

Each answer costs a little: a few tokens per provider, and one batch of commits for Claude. The check prints which providers answered, with the model each used.

Antigravity (`agy`) isn't checked here, because only the Windows app uses it, for Scout. Check it on the draft's installer with the release checklist.
