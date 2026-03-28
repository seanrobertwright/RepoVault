#!/usr/bin/env bash
# HookMaster Hook Runner
#
# Wraps hook execution with identification and error reporting.
# Sits between Claude Code and the actual hook script.
#
# Usage: bash hook-runner.sh <hook-id> <command...>
#
# Behavior:
#   Default:            silent on success; shows hook ID + stderr on failure
#   HOOKMASTER_DEBUG=1: also shows start/done messages
#
# Examples:
#   bash hook-runner.sh "auto-format" bash "/path/to/auto-format/script.sh"
#   bash hook-runner.sh "type-check" node "/path/to/type-check/script.js"

HOOK_ID="$1"
shift

# Debug: announce start
if [ "${HOOKMASTER_DEBUG:-}" = "1" ]; then
  echo "[HookMaster: $HOOK_ID] starting..."
fi

# Capture stderr to a temp file so we can replay it on failure
STDERR_FILE=$(mktemp)
trap 'rm -f "$STDERR_FILE"' EXIT

# Run the actual hook command, passing stdin through
"$@" 2>"$STDERR_FILE"
RC=$?

if [ $RC -ne 0 ]; then
  # Always show failure details (hook ID + exit code + stderr)
  echo "[HookMaster: $HOOK_ID] FAILED (exit $RC)"
  STDERR_CONTENT=$(cat "$STDERR_FILE" 2>/dev/null || echo "")
  if [ -n "$STDERR_CONTENT" ]; then
    echo "$STDERR_CONTENT" | head -20
  fi
elif [ "${HOOKMASTER_DEBUG:-}" = "1" ]; then
  echo "[HookMaster: $HOOK_ID] done"
fi

exit $RC
