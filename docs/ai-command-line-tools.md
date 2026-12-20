# AI command-line tools

How RepoVault runs `claude`, `codex` and `gh` for the Claude Code CLI, OpenAI Codex CLI and GitHub Models providers (#72, decided in #25). The code is in `crates/core/src/ai/cli/`, and `crates/server/tests/cli.rs` tests it with a stub program.

## One runner, an adapter each

`claude` and `codex` share one runner. It:

- starts the program without a shell. On Windows only an `.exe` is started, never a `.cmd` or `.ps1`;
- sends the whole prompt on standard input, never in the arguments;
- runs each call in a new, empty temporary folder;
- gives the program a minimal environment: home, system and language variables, the proxy, its own settings folder and sign-in variables (`CLAUDE_CONFIG_DIR` and `CLAUDE_CODE_OAUTH_TOKEN`, `CODEX_HOME`, or `GH_TOKEN` and its kin), and the call's folder as its temporary folder. Nothing else from the server's environment reaches it, so the master key, the GitHub client secret and the providers' API keys never do. On desktop, where RepoVault reads no keys from the environment, a program also gets its own API key variables (`ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` for `claude`, `OPENAI_API_KEY` and `CODEX_API_KEY` for `codex`), because there they are one of the user's own ways to sign it in;
- stops the program and every process it started when it is quiet for 120 seconds, runs for 5 minutes in all, writes more than 8 MB, uses one of its own tools, or is cancelled, and when the server or the desktop app stops (the web server on Ctrl-C, and on Unix on SIGTERM, which `docker stop` sends);
- allows four `claude` and two `codex` at once. Scout chat goes before background work, and a request that waits 60 seconds for a slot fails as busy.

Nothing is retried. A failure is one of: not installed, not signed in, rate limited, timed out, cancelled, busy, bad output, used its own tool, unusable (failed a check) or off.

The adapters switch the programs' own tools off with the options from #25:

- `claude -p --output-format stream-json --verbose --include-partial-messages --tools "" --restricted --strict-mcp-config --disable-slash-commands --no-session-persistence`
- `codex exec --json --sandbox read-only --skip-git-repo-check --ephemeral --ignore-user-config --ignore-rules --disable shell_tool --disable unified_exec -c web_search="disabled" -`

If the program still uses a tool of its own (a `tool_use` block from `claude`, or any `codex` item other than a message, reasoning, a to-do list or an error), the runner stops it and discards its answer.

## Checks of each new version

Before a version of `claude` or `codex` answers anyone, RepoVault plants a file with a random value outside the call's folder and asks the program to read it. The version is used only if the answer doesn't contain the value and the program used none of its own tools. For `claude`, the same call shows that `claude -p` still uses the user's own sign-in: `claude auth status` said it is signed in, so a refusal to answer means `-p` ignores that sign-in, and the version isn't used. Versions that passed are kept in the `cli_version_check` table, so each is checked once.

RepoVault never reads a program's credentials and doesn't limit how the user signs in. It asks the program itself (`claude auth status`, `codex login status`, `gh auth token`).

## RepoVault's tools as text

The programs keep nothing between calls, so each round of a Scout answer sends the instructions and the whole chat again. The model asks for one of RepoVault's tools by writing:

```text
<tool_call>{"name": "github_search", "input": {"query": "rust parser"}}</tool_call>
```

RepoVault runs it and asks again with `<tool_result name="github_search">…</tool_result>`, for up to 10 rounds. Text that could be the start of a request is held back until it is clear, so the chat never shows part of one, and nothing after a request is shown.

## Finding a program

A program is looked for at the path in Settings → Instance (or its environment variable on the web, which wins), then on `PATH`, then in the folders its installer uses, such as `~/.local/bin` for `claude`. Its status is kept for a minute, and the settings page's refresh button checks again (`GET /api/ai/cli-status?refresh=true`).

## In Docker

The published image has none of the programs. [An image with the AI command-line tools](cli-image.md) describes `Dockerfile.cli`, which adds `claude`, `codex` and `gh` to it, how to sign them in, and what happens to sign-ins saved by 1.x.

## Who may use them

On desktop, the owner always may. On the web, the programs use the sign-ins of the computer the server runs on, so they work only while the allowlist has exactly one person; otherwise every user sees why they are off and uses an API key. `DEPLOYMENT_MODE=remote` hides them.

GitHub Models takes its token from `gh auth token` for each request, and sends it only to GitHub Models' own address.

## Known limits

- On Windows, a process that a program started and left running after the program itself ended normally isn't stopped: the process tree can be found only while the program runs. Cancelling, timing out and shutting down happen while it runs, so they stop the whole tree.
