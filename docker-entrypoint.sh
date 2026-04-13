#!/bin/sh
set -e

# Seed database if needed, or re-seed if schema has changed.
# Compare migration checksums to detect when the seed.db has newer migrations
# than the running dev.db (e.g., after a rebuild with new migrations).
SEED_CHECKSUM=$(sha256sum /app/seed.db 2>/dev/null | cut -d' ' -f1 || echo "none")
STORED_CHECKSUM=""
if [ -f /app/data/.seed-checksum ]; then
    STORED_CHECKSUM=$(cat /app/data/.seed-checksum)
fi

if [ ! -f /app/data/dev.db ] || [ "$SEED_CHECKSUM" != "$STORED_CHECKSUM" ]; then
    if [ -f /app/data/dev.db ] && [ "$SEED_CHECKSUM" != "$STORED_CHECKSUM" ]; then
        echo "Schema changed — replacing database with fresh seed"
    fi
    cp /app/seed.db /app/data/dev.db
    echo "$SEED_CHECKSUM" > /app/data/.seed-checksum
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
