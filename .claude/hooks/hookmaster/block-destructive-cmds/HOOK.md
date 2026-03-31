---
id: block-destructive-cmds
name: "Block Destructive Commands"
description: "Blocks rm -rf, drop table, format, and other dangerous shell commands before execution."
category: security
event: PreToolUse
matcher: "Bash"
canBlock: true
handlerType: command
entrypoint: script.sh
author: seanrobertwright
version: 1.0.0
---

# Block Destructive Commands

Blocks rm -rf, drop table, format, and other dangerous shell commands before execution.

## Details

- **Event**: `PreToolUse`
- **Matcher**: `Bash`
- **Can Block**: Yes ⛔
- **Handler Type**: command
- **Category**: security

