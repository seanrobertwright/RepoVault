# Remote Deployment Guide (Tailnet / VPS)

How to make RepoVault internet-reachable safely. This covers TLS termination,
keeping the Python agent off the network, the mandatory environment checklist,
upgrades and backups, the GitHub OAuth token rotation runbook, and choosing
between a tailnet and a public VPS.

## 1. Overview

RepoVault is a **single-user** application. It may be made internet-reachable
via a tailnet (Tailscale) or a public VPS, but it is **never multi-tenant** —
exactly one GitHub identity is allowed to sign in, enforced by the
`AUTH_ALLOWED_GITHUB_LOGINS` allowlist, which the Rust server applies when
people sign in.

The deployment shape is always the same:

```text
Internet / tailnet  →  reverse proxy (TLS)  →  127.0.0.1:6809 (Next.js app)
                                                    │ internal Docker network only
                                                    └→ http://agent:8008 (Python agent)
```

## 2. TLS termination via reverse proxy

**Never terminate TLS in Next.js.** The app listens on plain HTTP bound to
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

## 3. The agent is NOT exposed

The `agent` service (Python FastAPI) has **no published ports**. The app
reaches it internally over the Docker network as `http://agent:8008`
(`PYTHON_AGENT_URL`). It must never be reachable from outside the Docker
network — it can execute AI CLI tools and write credentials.

Defense in depth: every request to the agent must carry the shared secret
`PYTHON_AGENT_TOKEN`. Generate it once and set it **identically** in both the
app and agent environments:

```sh
openssl rand -hex 32
```

If the token differs between the two services, all agent calls fail with 401.

## 4. Required env checklist (before exposure)

Do not expose the app until every one of these is set:

| Variable | Value / Notes |
| --- | --- |
| `AUTH_ALLOWED_GITHUB_LOGINS` | **REQUIRED.** Comma-separated GitHub logins or numeric IDs allowed to sign in. When set, it replaces the list saved on Settings → Instance at each start. The Rust server refuses to start when neither names anyone, unless it listens on loopback — **with an empty allowlist, any GitHub account can sign in** to your instance. |
| `NEXTAUTH_SECRET` | Random secret (`openssl rand -base64 32`). |
| `NEXTAUTH_URL` | `https://<domain>` — the public HTTPS URL served by the proxy. |
| `AUTH_TRUST_HOST` | `true` (app sits behind a reverse proxy). |
| `GITHUB_ID` / `GITHUB_SECRET` | OAuth app client ID/secret (see rotation runbook below). |
| `AI_ENCRYPTION_KEY` | Key used to encrypt stored AI provider credentials. |
| `PYTHON_AGENT_TOKEN` | Shared secret for the agent (`openssl rand -hex 32`), set identically in app + agent env. |

**OAuth callback URL:** update the GitHub OAuth app's authorization callback
URL to:

```text
https://<domain>/api/auth/callback/github
```

(GitHub OAuth apps allow one callback URL — if you also develop locally,
use a second OAuth app for `http://localhost:6809`.)

## 5. Upgrades and backups

Each time the app container starts, it backs up the database and then runs
`prisma migrate deploy`. It never replaces an existing database, and it creates a
missing one from the migrations. If the backup or a migration fails, the container
stops with a message and the app stays down, so check it after each upgrade:

```sh
docker compose up --build -d
docker compose logs app
```

Backups are in `/app/data/backups` on the `db_data` volume. That protects you from a
bad upgrade, but not from losing the host, so copy them to another machine too:

```sh
docker compose cp app:/app/data/backups/. ./repovault-backups
```

They contain the same GitHub token and AI keys as the database. Keep them private.

See [Upgrading](../README.md#upgrading) for how to go back to a backup, and for what
to do with a database made with `prisma db push`.

## 6. GitHub OAuth token rotation runbook (HARD-10)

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
4. Update `GITHUB_SECRET` in your local `.env` **and** in the deployment
   environment (compose env file / VPS secrets).
5. Restart the app and sign in again — re-authenticating issues a fresh
   access token, which is stored server-side.

## 7. Tailnet vs public VPS

- **Tailnet (recommended default):** `tailscale serve` keeps the app reachable
  **only from devices on your tailnet**. Nothing is public.
- **Public exposure via Tailscale:** `tailscale funnel` exposes the app to the
  **public internet** through Tailscale's relays. Only use funnel
  deliberately, with the full env checklist above satisfied.
- **Public VPS:** use the Caddy option with a real domain. The same rules
  apply — app bound to loopback, agent unpublished, allowlist set — plus keep
  the VPS itself patched and firewalled (only 80/443 open).
