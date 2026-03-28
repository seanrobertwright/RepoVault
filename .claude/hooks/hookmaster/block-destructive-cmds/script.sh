#!/usr/bin/env bash
# HookMaster — Block Destructive Commands
# Event: PreToolUse | Matcher: Bash | Can Block: YES

set -euo pipefail
INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty')

DANGEROUS_PATTERNS=(
  'rm -rf /'
  'rm -rf ~'
  'rm -rf \.'
  'mkfs\.'
  'dd if=/dev/zero'
  ':(){:|:&};:'
  '> /dev/sda'
  'chmod -R 777 /'
  'DROP TABLE'
  'DROP DATABASE'
  'TRUNCATE TABLE'
  'DELETE FROM .* WHERE 1'
  'format c:'
  'del /f /s /q'
)

for pattern in "${DANGEROUS_PATTERNS[@]}"; do
  if echo "$COMMAND" | grep -iqE "$pattern"; then
    jq -n '{
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "🔒 HookMaster: Destructive command blocked — pattern matched: '"$pattern"'"
      }
    }'
    exit 0
  fi
done

exit 0
