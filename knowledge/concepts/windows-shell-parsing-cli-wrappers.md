---
title: "Windows Shell Parsing in Node.js CLI Wrappers"
aliases: [windows-shell-escaping, gsd-commit-wrapper, node-shell-parsing-windows]
tags: [windows, shell, node-js, cli, git, cross-platform]
sources:
  - "daily/2026-04-18.md"
  - "daily/2026-07-07.md"
created: 2026-04-18
updated: 2026-07-07
---

# Windows Shell Parsing in Node.js CLI Wrappers

Node.js CLI wrappers that construct shell commands by interpolating user-provided strings (such as commit messages) are prone to parsing failures on Windows. The GSD framework's `gsd-tools.cjs commit` wrapper failed when commit messages contained special characters, parentheses, or complex formatting. The workaround was to bypass the wrapper and use raw `git add` + `git commit` directly.

## Key Points

- Windows shell (cmd.exe and PowerShell) has different escaping rules than Unix shells — characters like `(`, `)`, `&`, `^`, and `!` have special meaning
- Node.js `child_process.exec()` passes commands through the system shell, inheriting all platform-specific parsing quirks
- CLI wrappers that interpolate strings into shell commands are fragile on Windows even when they work reliably on Unix
- The fallback of using raw git commands directly avoids the wrapper's shell-parsing layer entirely
- `child_process.execFile()` or `child_process.spawn()` with `shell: false` avoids shell interpretation but requires array-based argument passing instead of string interpolation

## Details

The GSD framework provides a `gsd-tools.cjs commit` helper that wraps `git add` and `git commit` with additional logic (e.g., commit message formatting, state tracking). This wrapper constructs a shell command string containing the commit message and executes it via Node.js's `child_process` module. On Windows, commit messages containing parentheses (common in conventional commit format like `feat(scope): message`), ampersands, or other shell metacharacters caused the command to be parsed incorrectly by the Windows shell.

The fundamental issue is that Windows cmd.exe and PowerShell use different escaping conventions than Bash. In Bash, single quotes preserve literal strings and double quotes allow variable expansion but protect most special characters. In cmd.exe, `^` is the escape character, `()` can denote command grouping, and `&` separates commands. PowerShell adds yet another layer with its own quoting rules. A CLI wrapper that constructs commands as strings and passes them to `exec()` must handle all these variations, which is error-prone and platform-dependent.

The robust solution is to avoid shell interpretation entirely by using `child_process.spawn()` or `child_process.execFile()` with `shell: false` and passing arguments as an array. This sends the arguments directly to the executable without shell parsing. For git specifically: `spawn('git', ['commit', '-m', message], { shell: false })` passes the message as a single argument regardless of its content. When this refactoring isn't feasible, the pragmatic workaround — as used in this session — is to bypass the wrapper and invoke git directly from a context where argument handling is controlled.

A more specific variant of this bug surfaced during Phase 21 execution (July 2026): the `gsd-tools.cjs commit` wrapper word-splits multi-word commit messages on Windows shell. The root cause was narrowed to the `execGit` function's quoting logic in `~/.claude/get-shit-done/bin/lib/core.cjs`. In a single multi-agent session, 4+ executor agents independently hit this bug and all fell back to direct `git add` + `git commit` commands. The consistency of the failure across agents confirms this is a systemic issue in the GSD toolchain on Windows, not an edge case triggered by unusual commit messages.

## Related Concepts

- [[concepts/milestone-scope-creep-without-auditing]] - Discovered in the same session; both are process frictions encountered during v1.2 planning
- [[concepts/docker-oauth-callback-networking]] - Another cross-platform environment issue where the execution context (Docker/Windows) created unexpected failures

## Sources

- [[daily/2026-04-18.md]] - GSD `gsd-tools.cjs commit` wrapper failed on Windows with complex commit messages; fell back to raw `git add` + `git commit`
- [[daily/2026-07-07.md]] - 4+ executor agents in a single Phase 21 session all hit `execGit` word-splitting bug; root cause narrowed to quoting in `core.cjs`
