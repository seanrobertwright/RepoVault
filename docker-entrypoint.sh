#!/bin/sh
set -e

# Commands for repairing a database by hand. They work when the app cannot start.
case "$1" in
    prisma|record-migrations) exec node /opt/database/database.mjs "$@" ;;
esac

# Back up the database, then migrate it. If either fails, the container stops here.
node /opt/database/database.mjs back-up
node /opt/database/database.mjs migrate

# If CLAUDE_OAUTH_CREDENTIALS is set, write to credentials file
# so claude-cli.ts can call `claude -p` directly in this container.
# Borrowed from: github.com/AutoMaker-Org/automaker/docker-entrypoint.sh
if [ -n "$CLAUDE_OAUTH_CREDENTIALS" ]; then
    mkdir -p /root/.claude
    echo "$CLAUDE_OAUTH_CREDENTIALS" > /root/.claude/.credentials.json
    chmod 600 /root/.claude/.credentials.json
fi

exec "$@"
