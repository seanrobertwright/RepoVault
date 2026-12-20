# Upgrading a Docker install from 1.x to 2.0.0

## 1. Install `1.x` first

Version `2.0.0` adopts your database only once `1.1.0`, the last Node version, has
migrated it. If you run an older version, install `1.1.0`, start it once and check its
log, as its [release notes](releases/v1.1.0.md) describe. Skipping it can leave `2.0.0`
unable to open your database: it then stops without changing the file and lists what
doesn't match.

## 2. Back up your data

```bash
docker compose stop app
docker compose cp app:/app/data ./repovault-data-backup
```

## 3. Set the allowlist

Docker Compose now refuses to start without `AUTH_ALLOWED_GITHUB_LOGINS`. Set it in
`.env` to the GitHub logins or numeric IDs of the people who may sign in, separated by
commas:

```bash
AUTH_ALLOWED_GITHUB_LOGINS="your-login"
```

Without it, `docker compose up` stops with a message that names the variable.

More than one person may be on the list now: each has their own repos, notes, tags,
collections, AI keys and spend. The AI command-line tools and the Settings → Instance page
work only while the list has exactly one person.

## 4. Get the new Compose file and start

The Compose file now pulls the published image at an exact version,
`ghcr.io/seanrobertwright/repovault:2.0.0`, instead of building one. There is no `latest`
tag: you change version by changing the Compose file.

```bash
git fetch --tags
git checkout v2.0.0
docker compose pull
docker compose up -d --remove-orphans
docker compose logs app
```

`--remove-orphans` removes the Python agent's container. `2.0.0` has no agent.

What stays the same: port `6809`, published on `127.0.0.1` only, the `db_data` and
`claude_data` volumes, the database file `dev.db`, the SearXNG service and the GitHub
callback path `/api/auth/callback/github`. Your OAuth App needs no change.

## What happens on the first start

- **Your volumes change owner.** `1.x` ran as root. `2.0.0` runs as user `10001`, with a
  read-only filesystem, a temporary `/tmp`, no capabilities and no new privileges. A
  one-shot service, `volume-owner`, gives the files in both volumes to that user and
  exits before the app starts. `claude_data` is now the home folder,
  `/home/repovault`, instead of `/root`.
- **The database is adopted in place.** The server backs it up into `backups` in the data
  folder, then migrates it. The [README](../README.md#upgrading) lists what the first
  start changes. Docker reports the container healthy once the server answers; the
  health check runs `repovault healthcheck` and gives a first start ten minutes.
- **Everyone signs in again** with GitHub, once.

## Old settings

The server names the old settings it finds when it starts. Your `.env` can keep them,
but they do nothing, so remove them:

| Setting | Now |
| --- | --- |
| `NEXTAUTH_URL` | Still sets the public address, with a warning. Rename it to `REPOVAULT_PUBLIC_URL`. |
| `GITHUB_ID`, `GITHUB_SECRET` | Still work. The new names are `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. |
| `DATABASE_URL`, `NEXTAUTH_SECRET`, `AUTH_SECRET`, `AUTH_TRUST_HOST`, `PYTHON_AGENT_URL`, `PYTHON_AGENT_TOKEN` | Do nothing. One log line names those that are set. |
| `CLAUDE_OAUTH_CREDENTIALS` | Does nothing. The published image has no AI command-line tools. In an image you build with `claude` ([An image with the AI command-line tools](cli-image.md)), sign it in with `docker compose exec app claude auth login`. Sign-ins that 1.x saved in `claude_data` still work there. |

## Without Docker Compose

If you start the image with `docker run`, nothing changes the owner of an old volume. The
server then stops, says the data folder can't be written to, and prints the command that
fixes it. For a volume named `repovault_db_data`:

```bash
docker run --rm --user 0 --volume repovault_db_data:/app/data --entrypoint chown \
  ghcr.io/seanrobertwright/repovault:2.0.0 -R 10001:10001 /app/data
```

Give the container time to stop: the server lets running requests finish for 20 seconds,
then quits. Compose waits 30 seconds; with `docker run`, add `--stop-timeout 30`.

## If something goes wrong

If the backup or a migration fails, the server stops with a message and the database
stays as it was. Read `docker compose logs app`. To go back, check out `v1.1.0`, put back the backup from step
2, and start it:

```bash
git checkout v1.1.0
docker compose down
docker run --rm --volume repovault_db_data:/app/data --volume "$PWD/repovault-data-backup:/backup:ro" \
  --entrypoint sh debian:trixie-slim -c 'rm -rf /app/data/* && cp -a /backup/. /app/data/'
docker compose up --build -d
```

The volume's name starts with your Compose project's name, which is the folder's name
unless you set another; `docker volume ls` shows it.
