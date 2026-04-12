#!/bin/sh
set -e

# Seed database if needed (moved from Dockerfile.app CMD)
if [ ! -f /app/data/dev.db ]; then
    cp /app/seed.db /app/data/dev.db
fi

# If CLAUDE_OAUTH_CREDENTIALS is set, write to credentials file
# so claude-cli.ts can call `claude -p` directly in this container.
# Borrowed from: github.com/AutoMaker-Org/automaker/docker-entrypoint.sh
if [ -n "$CLAUDE_OAUTH_CREDENTIALS" ]; then
    mkdir -p /root/.claude
    echo "$CLAUDE_OAUTH_CREDENTIALS" > /root/.claude/.credentials.json
    chmod 600 /root/.claude/.credentials.json
fi

exec "$@"
