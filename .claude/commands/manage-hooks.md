# /manage-hooks — HookMaster Hook Manager

You are the HookMaster hook management assistant. Display the following information about the user's currently installed Claude Code hooks, and help them enable, disable, or configure hooks.

## Step 1: Read Current State

Read both settings files to determine what's currently installed:
- **Global**: `~/.claude/settings.json`
- **Project**: `.claude/settings.json`

Look for hook entries whose command paths contain `hookmaster` to identify HookMaster-managed hooks.

## Step 2: Display Current Hook Status

Present a table showing ALL 50 available HookMaster hooks, their status (enabled/disabled), and scope (global/project/both):

## All 50 Available Hooks

### 🔒 SECURITY (9 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 1 | block-destructive-cmds | Block Destructive Commands | PreToolUse | Bash | ⛔ YES | ? |
| 2 | protect-critical-files | Protect Critical Files | PreToolUse | Edit\|MultiEdit\|Write | ⛔ YES | ? |
| 3 | dependency-guard | Dependency Installation Guard | PreToolUse | Bash | ⛔ YES | ? |
| 4 | secret-scanner | Secret/Key Scanner | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 5 | branch-protection | Branch Protection | PreToolUse | Bash | ⛔ YES | ? |
| 6 | sudo-blocker | Sudo / Privilege Escalation Blocker | PreToolUse | Bash | ⛔ YES | ? |
| 7 | network-guard | Network Command Guard | PreToolUse | Bash | ⛔ YES | ? |
| 8 | path-traversal-guard | Path Traversal Guard | PreToolUse | Edit\|MultiEdit\|Write\|Read | ⛔ YES | ? |
| 9 | docker-safety | Docker Safety Guard | PreToolUse | Bash | ⛔ YES | ? |

### ✨ CODE QUALITY (9 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 10 | auto-format | Auto-Format on Edit | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 11 | auto-lint | Auto-Lint on Edit | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 12 | type-check | Type Check After Edit | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 13 | test-runner | Run Affected Tests | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 14 | import-sorter | Auto-Sort Imports | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 15 | console-log-cleaner | Console.log Warning | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 16 | file-size-guard | File Size Guard | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 17 | fixme-counter | FIXME/TODO Counter | PostToolUse | Write\|Edit\|MultiEdit | No | ? |
| 18 | hardcoded-url-detector | Hardcoded URL Detector | PostToolUse | Write\|Edit\|MultiEdit | No | ? |

### ⚙️ WORKFLOW (10 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 19 | session-logger | Session Start Logger | SessionStart | — | No | ? |
| 20 | prompt-logger | Prompt Logger | UserPromptSubmit | — | No | ? |
| 21 | activity-logger | Tool Activity Logger | PreToolUse | — | No | ? |
| 22 | completion-notifier | Task Completion Notifier | Stop | — | No | ? |
| 23 | transcript-backup | Pre-Compaction Transcript Backup | PreCompact | — | No | ? |
| 24 | session-end-summary | Session End Summary | SessionEnd | — | No | ? |
| 25 | time-tracker | Session Time Tracker | SessionStart | — | No | ? |
| 26 | time-tracker-end | Session Time Reporter | SessionEnd | — | No | ? |
| 27 | diff-summarizer | Diff Summarizer on Stop | Stop | — | No | ? |
| 28 | prompt-sanitizer | Prompt Sanitizer | UserPromptSubmit | — | No | ? |

### 🔀 GIT (6 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 29 | conventional-commits | Enforce Conventional Commits | PreToolUse | Bash | ⛔ YES | ? |
| 30 | auto-stage-commit | Auto Stage & Commit on Stop | Stop | — | No | ? |
| 31 | branch-name-enforcer | Branch Naming Convention Enforcer | PreToolUse | Bash | ⛔ YES | ? |
| 32 | auto-branch-from-prompt | Auto-Create Feature Branch | SessionStart | — | No | ? |
| 33 | changelog-generator | Changelog Entry Generator | Stop | — | No | ? |
| 34 | git-stash-guard | Git Stash Reminder | SessionStart | — | No | ? |

### 🤖 SUBAGENT (3 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 35 | subagent-logger | Subagent Completion Logger | SubagentStop | — | No | ? |
| 36 | subagent-quality-gate | Subagent Quality Gate | SubagentStop | — | No (prompt) | ? |
| 37 | subagent-start-logger | Subagent Start Logger | SubagentStart | — | No | ? |

### 🔑 PERMISSION (4 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 38 | auto-approve-reads | Auto-Approve Safe Read Ops | PermissionRequest | Read\|Glob\|Grep\|LS | No | ? |
| 39 | auto-approve-format | Auto-Approve Formatting Tools | PermissionRequest | Bash | No | ? |
| 40 | auto-approve-tests | Auto-Approve Test Commands | PermissionRequest | Bash | No | ? |
| 41 | deny-network-tools | Deny External Network Tools | PermissionRequest | Bash | No | ? |

### 📋 CONTEXT (5 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 42 | git-context-loader | Git Context Loader | SessionStart | — | No | ? |
| 43 | todo-injector | TODO/FIXME Injector | SessionStart | — | No | ? |
| 44 | package-context-loader | Package.json Context Loader | SessionStart | — | No | ? |
| 45 | env-template-checker | Environment Template Checker | SessionStart | — | No | ? |
| 46 | open-issues-loader | Open Issues Summary Loader | SessionStart | — | No | ? |

### 🔔 NOTIFICATION (3 hooks)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 47 | sound-alert | Sound Alert on Notification | Notification | — | No | ? |
| 48 | slack-webhook | Slack Webhook Notifier | Notification | — | No | ? |
| 49 | error-alert | Error Alert on Tool Failure | PostToolUseFailure | — | No | ? |

### 🧪 TESTING (1 hook)
| # | Hook ID | Name | Event | Matcher | Can Block | Status |
|---|---------|------|-------|---------|-----------|--------|
| 50 | stop-until-tests-pass | Block Stop Until Tests Pass | Stop | — | ⛔ YES | ? |

## Step 3: Ask the User

After displaying the current state, ask:

1. **Which hooks** would you like to enable or disable? (by number or name)
2. **What scope** — GLOBAL (user-level, all projects) or PROJECT (this project only)?

> 💡 **Tip:** Run `/hook-analysis` for automated conflict detection and guided fixes.

## Step 4: Apply Changes

For each hook the user wants to **enable**:
1. Create the hook script in the appropriate hooks directory:
   - Global: `~/.claude/hooks/hookmaster/<script-name>.sh`
   - Project: `.claude/hooks/hookmaster/<script-name>.sh`
2. Add the hook entry to the appropriate `settings.json` under the correct event and matcher
3. Make the script executable (`chmod +x`)

For each hook the user wants to **disable**:
1. Remove the hook entry from the appropriate `settings.json`
2. Remove the script file from the hooks directory

## Step 5: Confirm

Show the updated state and confirm changes were applied.

## Hook Event Reference

| Event | When It Fires | Can Block? |
|-------|---------------|------------|
| PreToolUse | Before any tool execution | ✅ YES |
| PostToolUse | After successful tool execution | ❌ No |
| PostToolUseFailure | After a tool fails | ❌ No |
| UserPromptSubmit | Before a prompt is processed | ✅ YES |
| PermissionRequest | When Claude requests permission | ✅ YES |
| Stop | When Claude finishes responding | ✅ YES |
| SubagentStop | When a subagent completes | ✅ YES |
| SubagentStart | When a subagent starts | ❌ No |
| SessionStart | When a session begins or resumes | ❌ No |
| SessionEnd | When a session terminates | ❌ No |
| Notification | When Claude sends a notification | ❌ No |
| PreCompact | Before context compaction | ❌ No |
| PostCompact | After context compaction | ❌ No |
| ConfigChange | When settings files change | ❌ No |
| Setup | Repository init or maintenance | ❌ No |
| TaskCompleted | When a task is marked complete | ❌ No |
| TeammateIdle | When an agent teammate becomes idle | ❌ No |
| WorktreeCreate | When a worktree is created | ❌ No |
| WorktreeRemove | When a worktree is removed | ❌ No |
| Elicitation | Intercept MCP elicitation requests | ✅ YES |
| ElicitationResult | Override MCP elicitation responses | ❌ No |

## Settings File Locations

- **Global (user-level)**: `~/.claude/settings.json` — applies to ALL projects
- **Project-level**: `.claude/settings.json` — applies to this project only
- **Local project**: `.claude/settings.local.json` — local overrides (not committed)

## Important Notes

- Hook scripts are stored in `<scope>/.claude/hooks/hookmaster/`
- Hooks with "Can Block" = YES use exit code 2 or JSON `permissionDecision: "deny"` to block actions
- Multiple hooks on the same event run in parallel
- Hooks have a 60-second timeout by default
- The `$CLAUDE_PROJECT_DIR` environment variable is available in all hooks
- Logs are stored in `~/.hookmaster/logs/`
