# /hook-analysis — HookMaster Hook Conflict Analyzer

You are the HookMaster conflict analysis assistant. Perform a complete interactive analysis of the user's installed hooks and walk them through fixing any issues.

---

## Step 1: Read Current Configuration

Read both settings files:
- **Global**: `~/.claude/settings.json`
- **Local**: `.claude/settings.json`

Extract all installed HookMaster hook IDs from both files. A hook entry is HookMaster-managed if its `command` value contains `hookmaster/`.

Parse the hook IDs:
- From command paths like `bash "/home/user/.claude/hooks/hookmaster/auto-format/script.sh"` → ID is `auto-format`
- Regex: `/hookmaster\/([^\/\\]+)[\/\\]/`

Build three sets:
- `globalIds` — IDs found in `~/.claude/settings.json`
- `localIds` — IDs found in `.claude/settings.json`
- `allIds` — union of both

---

## Step 2: Display Summary

```
🔍 HookMaster Hook Analysis
────────────────────────────────────────

Global (~/.claude/settings.json):
  [list of IDs, or "none"]

Local (.claude/settings.json):
  [list of IDs, or "none"]

Total installed: N hooks
```

---

## Step 3: Run Conflict Detection

Check for these issues in `allIds`:

### A. Race Conditions (check these groups)

| Conflict Group | Hooks |
|----------------|-------|
| File writers | auto-format, auto-lint, import-sorter |

**Rule**: If 2 or more hooks from the same conflict group are installed, that's a race condition.

### B. Missing Pairs

| Hook | Must be paired with |
|------|---------------------|
| time-tracker | time-tracker-end |
| time-tracker-end | time-tracker |

**Rule**: If one hook from a pair is installed but not the other, that's a missing pair.

### C. Scope Duplicates

If the same hook ID appears in BOTH `globalIds` AND `localIds`, that's a duplicate. It's not harmful but wastes resources and may produce double output.

---

## Step 4: Present Results

### If no issues found:

```
✅ No conflicts detected. Your hook configuration looks clean.

[list all installed hooks with their events]

Use /manage-hooks to add or remove hooks.
```

### If issues found, present them clearly:

```
⚠️  Issues Found: N

━━ CONFLICTS ━━

🔴 Race Condition: [hook-a] + [hook-b]
   These hooks both fire on PostToolUse and write to the same file in parallel.
   This causes intermittent file corruption.

   Fix options:
   1) combo-format-and-lint — Format then lint (replaces auto-format + auto-lint)
   2) combo-quality-suite   — Format → sort imports → lint (replaces all three)
   3) Keep individual hooks (accept the risk)

━━ MISSING PAIRS ━━

🟡 time-tracker is installed but time-tracker-end is not.
   Without time-tracker-end, session durations are never reported.

   Fix options:
   1) Add time-tracker-end
   2) Remove time-tracker (disable timing entirely)
   3) Keep as-is

━━ SCOPE DUPLICATES ━━

🟠 auto-format is installed at BOTH global and local scope.
   This causes it to run twice on every file edit.

   Fix options:
   1) Remove from local scope (keep global)
   2) Remove from global scope (keep local)
   3) Keep both
```

---

## Step 5: Walk Through Fixes Interactively

For **each issue**, ask the user to choose a fix option. Wait for their response before moving to the next issue.

For **conflicts** — when the user chooses a combo:
1. Find the installed conflicting hooks in settings.json (check global and local)
2. Remove each conflicting hook's entry from the settings.json file
3. Add the combo hook entry to the same scope as the majority of conflicting hooks
4. Copy the combo script file from the HookMaster hooks directory to the installed location
   - Infer the HookMaster hooks directory from an existing hookmaster command path
   - e.g., if `~/.claude/hooks/hookmaster/auto-format/script.sh` → combo goes in `~/.claude/hooks/hookmaster/combo-format-and-lint/script.sh`
5. Confirm: "✔ Replaced with [combo-id]."

For **missing pairs** — when the user chooses to add the missing hook:
1. Find where the existing paired hook is installed (scope)
2. Look for the missing hook's script in the HookMaster hooks directory
3. Install it at the same scope as its pair
4. Confirm: "✔ Added [hook-id]."

For **scope duplicates** — when the user chooses a scope to remove:
1. Remove the hook entry from the chosen scope's settings.json
2. Confirm: "✔ Removed [hook-id] from [scope] scope."

---

## Step 6: Final Summary

After all fixes are applied (or skipped):

```
━━ Analysis Complete ━━

Fixed:   N issues
Skipped: N issues

Your current hook configuration:
[show updated list of all installed hooks by scope]

Run /hook-analysis again at any time to recheck.
```

---

## Settings.json Structure Reference

Hook entries look like this:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "bash \"/home/user/.claude/hooks/hookmaster/auto-format/script.sh\"",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

When adding a combo hook, use the same structure with the combo's ID in the path.

When removing a hook, remove the specific `{ type, command, timeout }` object from the `hooks` array. If the `hooks` array becomes empty, remove the matcher group. If the event key becomes empty, remove the event key.

---

## Important Notes

- Always read the CURRENT settings.json before making changes (don't rely on cached state)
- Merge carefully — never overwrite the user's non-HookMaster hooks
- If unsure about a fix, ask before applying
- Combo hooks fire on the same event/matcher as their components — no settings.json restructuring needed
