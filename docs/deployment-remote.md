# Remote Deployment Guide (Tailnet / VPS)

How to make RepoVault internet-reachable safely. This covers TLS termination,
the mandatory environment checklist, upgrades and backups, the GitHub OAuth token rotation runbook, and choosing
between a tailnet and a public VPS.

## 1. Overview

RepoVault may be made internet-reachable via a tailnet (Tailscale) or a public
VPS. Only the GitHub accounts on the `AUTH_ALLOWED_GITHUB_LOGINS` allowlist can
sign in, which the Rust server checks when people sign in. Each person on it has
their own repos, notes, tags, collections, AI keys and spend. The AI
command-line tools and the Settings → Instance page work only while the list has
exactly one person, because they act for the whole server.

The deployment shape is always the same:

```text
Internet / tailnet  →  reverse proxy (TLS)  →  127.0.0.1:6809 (the Rust server)
```

## 2. TLS termination via reverse proxy

**Never expose the server directly.** It listens on plain HTTP bound to
`127.0.0.1:6809` (see `docker-compose.yml` — the app publishes
`127.0.0.1:6809:6809`), so only a reverse proxy running on the same host can
reach it. Put one of the following in front:

### Option A: Caddy (automatic HTTPS)

`Caddyfile`:

```text
repovault.example.com {
    reverse_proxy 127.0.0.1:6809
}
```

That single line gets you automatic Let's Encrypt certificates, HTTP→HTTPS
redirect, and renewal.

### Option B: Tailscale serve (tailnet-only HTTPS)

```sh
tailscale serve https / http://127.0.0.1:6809
```

Tailscale provisions a certificate for your tailnet hostname
(`<machine>.<tailnet>.ts.net`) and proxies to the loopback-bound app.

## 3. Required env checklist (before exposure)

Do not expose the app until every one of these is set:

| Variable | Value / Notes |
| --- | --- |
| `AUTH_ALLOWED_GITHUB_LOGINS` | **REQUIRED.** Comma-separated GitHub logins or numeric IDs allowed to sign in. When set, it replaces the list saved on Settings → Instance at each start. The Rust server refuses to start when neither names anyone, unless it listens on loopback — **with an empty allowlist, any GitHub account can sign in** to your instance. |
| `REPOVAULT_PUBLIC_URL` | `https://<domain>` — the public HTTPS URL served by the proxy. `NEXTAUTH_URL` still works, with a warning at each start. |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | OAuth app client ID/secret (see rotation runbook below). `GITHUB_ID` / `GITHUB_SECRET` work too. |
| `DEPLOYMENT_MODE` | `remote`, so that no AI provider uses the host's own sign-ins and no AI address on a private network is accepted. |

The master key that encrypts stored credentials is made on the first start and kept
in the data folder, unless `REPOVAULT_MASTER_KEY` sets it. Back it up with the database.

**OAuth callback URL:** update the GitHub OAuth app's authorization callback
URL to:

```text
https://<domain>/api/auth/callback/github
```

(GitHub OAuth apps allow one callback URL — if you also develop locally,
use a second OAuth app for `http://localhost:6809`.)

## 4. Upgrades and backups

Before the server changes an existing database, it backs it up. It never replaces an
existing database, and it creates a missing one. If the backup or a migration fails,
the server stops with a message and the app stays down, so check it after each upgrade:

```sh
docker compose pull
docker compose up -d --remove-orphans
docker compose logs app
```

Backups are in `/app/data/backups` on the `db_data` volume. That protects you from a
bad upgrade, but not from losing the host, so copy them to another machine too:

```sh
docker compose cp app:/app/data/backups/. ./repovault-backups
```

They contain the same data as the database. Backups taken before the first start of
2.0.0, including the one it takes itself, hold the GitHub token in plain text. Keep them
private, or delete them once 2.0.0 works.

To move from 1.x, follow [the upgrade guide](upgrading-to-2.md). See
[Upgrading](../README.md#upgrading) for what the first start of 2.0.0 changes.

## 5. GitHub OAuth token rotation runbook (HARD-10)

**Why:** the local SQLite DB sidecar files (which contain the live `gho_`
OAuth token) were at one point tracked in a git repository that has a remote.
They have since been untracked, but rotate the credentials as
defense-in-depth — assume the old secret and token may have been exposed.

Rotate as follows:

1. Go to <https://github.com/settings/developers> → **OAuth Apps** → the
   RepoVault OAuth App.
2. Click **Generate a new client secret**, then delete the old secret.
3. Revoke the existing user grant: <https://github.com/settings/applications>
   → the RepoVault app → **Revoke access** (or use the OAuth app's
   "Revoke all user tokens" button). This invalidates any leaked `gho_` token.
4. Update `GITHUB_CLIENT_SECRET` in your local `.env` **and** in the deployment
   environment (compose env file / VPS secrets).
5. Restart the app and sign in again — re-authenticating issues a fresh
   access token, which is stored server-side.

## 6. Tailnet vs public VPS

- **Tailnet (recommended default):** `tailscale serve` keeps the app reachable
  **only from devices on your tailnet**. Nothing is public.
- **Public exposure via Tailscale:** `tailscale funnel` exposes the app to the
  **public internet** through Tailscale's relays. Only use funnel
  deliberately, with the full env checklist above satisfied.
- **Public VPS:** use the Caddy option with a real domain. The same rules
  apply — app bound to loopback, allowlist set — plus keep
  the VPS itself patched and firewalled (only 80/443 open).
