# Phase 20: Front-Door Security - Research

**Researched:** 2026-07-07
**Domain:** Perimeter hardening for a single-user, internet-reachable Next.js 16 + Auth.js v5 + FastAPI app (Docker/tailnet/VPS)
**Confidence:** HIGH (findings are code-verified against the live tree; framework APIs cross-checked against Next.js/Auth.js official docs)

## Summary

This phase is unusually well-specified: the 2026-07-03 comprehensive review already located every defect with `file:line` and a suggested fix, and the requirements (HARD-04…12) restate them. Research here confirms each finding against the current source, resolves the *implementation* questions the review left open (exact APIs, blast radius, ordering hazards), and flags two places where the "obvious" fix would break something.

The two non-obvious traps: **(1) HARD-06 host binding** — in Docker the agent must stay bound to `0.0.0.0` *inside its container* (the app reaches it over the compose bridge network as `http://agent:8008`); the real fix is to stop *publishing* the port to the host and gate every route with a shared secret, not to change the bind address (which `run.py` already sets to `127.0.0.1` for bare-metal). **(2) HARD-08** — Auth.js v5's `session` callback output is the *same object* returned to server-side `auth()` calls and serialized to the client `/api/auth/session` endpoint. Removing `accessToken` from the callback removes it everywhere, so ~30 server files that read `session.accessToken` must be migrated to a new server-only `Account` lookup. This is the largest single task in the phase.

**Primary recommendation:** Sequence the work so the low-risk, file-disjoint fixes (HARD-04, HARD-05, HARD-09, HARD-10, HARD-11) land first as small independent plans, then do the two cross-cutting refactors (HARD-06 agent-secret across all callers, HARD-08 token-off-session across all readers) as dedicated plans with their own verification, and finish with the Docker/compose changes (HARD-07) and the deployment doc (HARD-12).

<user_constraints>
## User Constraints

No `CONTEXT.md` exists for this phase (no `/gsd:discuss-phase` was run). Constraints are taken from the milestone requirements and ROADMAP:

### Locked Decisions (from v1.3-REQUIREMENTS.md + ROADMAP Phase 20)
- **Threat model is SINGLE-USER but internet-reachable** (Docker, tailnet, possibly VPS). One GitHub identity only. Memory refs: `scope-single-user-remote`, `ai-provider-tos-strategy`.
- **Multi-user / multi-tenant isolation remains OUT OF SCOPE.** Therefore ownership-scoping on data routes is *optional*; enforcing authentication is *required*. Do not add per-user isolation machinery beyond what already exists.
- HARD-01/02/03 quick-wins are **already done** — do NOT re-plan them (sign-in allowlist in `auth.ts` `signIn` callback, log-viewer XSS `escapeXML:true`, clone RCE `execFile`).
- The 9 requirements HARD-04…HARD-12 are the entire phase scope.

### Claude's Discretion
- Exact env-var name for the agent shared secret (recommendation: `PYTHON_AGENT_TOKEN`, header `X-Agent-Token`).
- Whether to **remove** ttyd from the prod image vs **password-protect + loopback-bind** it (recommendation: remove from prod `start.sh`).
- CSP strictness (recommendation: pragmatic `'unsafe-inline'` CSP, not nonce-based — see HARD-09 rationale).
- Deployment-doc reverse proxy choice (Caddy vs nginx vs Traefik vs `tailscale serve`).

### Deferred Ideas (OUT OF SCOPE for Phase 20)
- All Phase 21 foundation-correctness / cost-safety items (FOUND-*, COST-*) — including the *other* bugs in `token.ts` (REST-401 refresh), `github-cache.ts`, and `classifier.ts`. Phase 20 touches `token.ts` ONLY for the env-name mismatch (HARD-04); leave the SYNC-09 REST-refresh logic alone.
- Rate-limit silent `return []` fallback (FOUND-05) — a different concern from the HARD-11 fan-out caps.
- Provider realignment (PROV-*), GitGowen UI (Phases 23-24).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support (verified locations + fix approach) |
|----|-------------|------------------------------------------------------|
| HARD-04 | Fix `GITHUB_ID/SECRET` env-name mismatch in token refresh | `src/lib/graph/sync/token.ts:27-30` reads `GITHUB_CLIENT_ID/GITHUB_CLIENT_SECRET`; rest of app uses `GITHUB_ID/GITHUB_SECRET` (`auth.ts:30-31`, `.env.example:11-12`, `docker-compose.yml:13-14`). token.ts is the ONLY production reader of the `_CLIENT_` names. Fix + test update below. |
| HARD-05 | Add `auth()` to the two orphan collections routes | `src/app/api/collections/[id]/route.ts` (GET/PATCH/DELETE) and `.../[id]/repos/route.ts` (POST/DELETE) — each method has a `// TODO: auth check`. Verified these are the ONLY two non-NextAuth routes lacking any auth reference. Copy the `repos/[id]/route.ts` inline pattern. |
| HARD-06 | Agent shared-secret + host binding; gate/remove credentials endpoint | `python-agent/main.py` (12 routes, no auth; `/api/auth/credentials:211` writes verbatim to `~/.claude/.credentials.json`). `run.py:5` already binds `127.0.0.1`; `Dockerfile.agent:60` binds `0.0.0.0`. 4 Next.js caller files must send the header. |
| HARD-07 | Remove/gate ttyd; stop publishing port ranges; loopback behind proxy | `Dockerfile.agent:16-20,52-63` (builds+starts `ttyd ... bash` as root, `--reload`); `docker-compose.yml:33-36` publishes `7681`, `1024-1999`, `8008`. |
| HARD-08 | Remove GitHub access token from client-visible session | `src/lib/auth.ts:90-92` attaches `accessToken` in the `session` callback. ~30 server files read `session.accessToken` (52 more go through `withGitHubSession`). Full blast-radius map below. |
| HARD-09 | Security headers in `next.config.ts` | `next.config.ts` currently has NO `headers()`. Must add CSP (`frame-ancestors 'none'` min), `X-Content-Type-Options`, `Referrer-Policy`. CSP must not break the inline theme script in `layout.tsx:44` or GitHub avatars/README images. |
| HARD-10 | Rotate GitHub OAuth token; tighten `.dockerignore` | Runbook step (rotate secret at github.com) + `.dockerignore` additions: `*.db*`, `.planning`, `knowledge`, `daily`. Current `.dockerignore` lacks all four. |
| HARD-11 | Encode `path` param; cap fan-out repo lists | `src/app/api/repos/[id]/contents/route.ts:36-38` (raw `path` into URL); `src/app/api/github/status/route.ts:18` (uncapped `repos` split). Also check `github/repos/contents` + `github/content`. |
| HARD-12 | Reverse-proxy/HTTPS deployment doc | New doc: TLS termination, agent not exposed, tailnet/VPS, env checklist incl. `AUTH_ALLOWED_GITHUB_LOGINS`, updated OAuth callback URL. |
</phase_requirements>

## Standard Stack

No new libraries are required. This phase is configuration + refactoring against the existing stack. Confirmed versions:

### Core (already installed)
| Library | Version | Relevance |
|---------|---------|-----------|
| next | 16.1.6 | `async headers()` in `next.config.ts` for HARD-09; App Router server components read the session |
| next-auth (Auth.js) | 5.0.0-beta.30 | `session` callback semantics drive HARD-08; database session strategy |
| @auth/prisma-adapter | 2.11.1 | `Account` table holds `access_token`/`refresh_token`/`expires_at` — the server-side token source for HARD-08 |
| react | 19.2.3 | — |
| fastapi + uvicorn + pydantic | (unpinned in `python-agent/requirements.txt`) | HARD-06 shared-secret dependency, host binding |

### Supporting (test/verify)
| Library | Version | Use |
|---------|---------|-----|
| vitest | 4.1.0 | TS unit tests (`npm test` → `vitest run`) |
| pytest | >=8.0.0 | Python agent tests (`python-agent/tests/`) |
| httpx | >=0.27.0 | FastAPI `TestClient` for exercising the shared-secret dependency |

**No installs needed.** (FastAPI's `Security`/`Header` and `APIKeyHeader` ship with FastAPI itself.)

## Architecture Patterns

### Pattern 1: Correct API-route auth guard (for HARD-05)
The canonical pattern in this codebase places the auth check **before** the `try` block, returning (not throwing) a 401. Copy `src/app/api/repos/[id]/route.ts:10-13`:

```typescript
// Source: src/app/api/repos/[id]/route.ts (verified)
import { auth, type SessionWithToken } from "@/lib/auth";

export async function GET(_request, { params }) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try { /* ... existing body, delete the `// TODO: auth check` comment ... */ }
}
```

**Do NOT use `requireAuth()` here.** `requireAuth()` (`auth.ts:135`) *throws* a `NextResponse`. The collections routes wrap their bodies in `try/catch (error) { ...return 500 }`, so a thrown `NextResponse` would be swallowed by the catch and turned into a 500. The inline `auth()` check placed *outside* the try is the safe, consistent pattern. Single-user → `session?.user?.id` is sufficient; ownership filtering on `Collection` is optional and out of scope.

### Pattern 2: Server-only token retrieval (for HARD-08)
The `Account` table is the source of truth. Two existing patterns already read it server-side:
- `auth.ts` `session` callback (`:80-88`) — `prisma.account.findFirst({ where:{ userId, provider:"github" }, select:{ access_token:true } })`
- `token.ts` `withGitHubToken` (`:63-65`) — same query, full row.

Introduce ONE shared helper and route everything through it:

```typescript
// Recommended new helper in src/lib/auth.ts (or src/lib/github-token.ts)
export async function getGitHubAccessToken(userId: string): Promise<string | null> {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "github" },
    select: { access_token: true },
  });
  return account?.access_token ?? null;
}
```

Then:
1. **Remove** `auth.ts:90-92` (stop attaching `accessToken` in the `session` callback).
2. `withGitHubSession` (`src/lib/with-github-session.ts:18-26`) — fetch via helper using `session.user.id`. **Fixes 52 wrapper routes at once.**
3. `requireAuthWithToken` (`auth.ts:143-149`) — fetch via helper, populate the returned object's `accessToken` server-side so its consumers (`import/stars|owned|forks|following`) stay unchanged.
4. Migrate the ~24 direct `session.accessToken` readers + `import-repos.ts` + the viewer server pages (full list under HARD-08 below).

### Anti-Patterns to Avoid
- **Nonce-based CSP for HARD-09** — Next.js App Router + the static inline theme script in `layout.tsx:44` make a strict nonce CSP require middleware nonce injection and per-render wiring. Overkill for a single-user app; use `'unsafe-inline'`.
- **Changing the agent bind to `127.0.0.1` in Docker** — breaks app→agent traffic on the compose bridge. Bind stays `0.0.0.0` *inside the container*; remove the *host port publish* instead.
- **Deleting `token.ts`'s SYNC-09 refresh logic** while fixing HARD-04 — the REST-401 refresh bug is Phase 21 (FOUND-02). Touch only the env-var names.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Agent request auth | Custom token parsing per route | FastAPI dependency (`Security` + `APIKeyHeader`, or a `Depends` reading `Header`) applied globally | One dependency covers all 12 routes; constant-time compare via `secrets.compare_digest` |
| CSP / security headers | Middleware string-building per response | Next.js `async headers()` in `next.config.ts` | Static, applied to all routes, no per-request cost |
| Path sanitization | Regex-strip `..` | Split on `/`, reject `..`/empty segments, `encodeURIComponent` each, rejoin | GitHub contents paths legitimately contain `/`; blanket-encoding breaks nested paths |
| HTTPS / TLS termination | App-level TLS | Reverse proxy (Caddy auto-HTTPS / `tailscale serve`) | Never terminate TLS in Next.js; standard ops practice |

**Key insight:** every one of these has a first-class framework mechanism; hand-rolling introduces exactly the edge-case gaps this phase exists to close.

## Common Pitfalls

### Pitfall 1: HARD-08 breaks server components silently
`session.accessToken` is read by **server components** too, not just API routes: `src/app/(viewer)/[owner]/[repo]/page.tsx:31,33`, `.../blob/[[...path]]/page.tsx:29,33`, `.../commits/page.tsx:18,22`, `.../branches/page.tsx:14,18`, and `.../pulls/new/page.tsx:19`. These `redirect("/login")` on missing token today. After removing it from the session, they must call `getGitHubAccessToken(session.user.id)`. **Warning sign:** viewer pages redirect-loop or Octokit calls 401 after the change. `src/lib/import-repos.ts:12,79` also reads `session.accessToken!`.

### Pitfall 2: The 1024-1999 port range is (probably) already unnecessary
The comment claims it's for "OAuth callback ports for CLI login flows," but the *implemented* flows don't need a localhost listener: `codex login --device-auth` (device code), `gh auth login --web` (device), and Claude login pastes a code back via `/api/auth/callback` (`main.py:234`). Dropping `1024-1999` should not break the paste/device flows. **Verify** by testing a CLI login after removal; document that CLI logins use device/paste, not loopback callbacks.

### Pitfall 3: Agent port default mismatch
`run.py:5` binds **8010**, `.env.example:24` = **8010**, `cli-status/route.ts:4` defaults **8010**, but `Dockerfile.agent` `ENV PORT=8008`, `docker-compose.yml` maps **8008**, and `gemini-cli.ts:12` + `batch.ts` default **8008**. Any HARD-06/07 change that touches ports must standardize this or callers silently miss the agent. **Recommendation:** standardize on 8008 for Docker and make bare-metal follow `PYTHON_AGENT_URL`.

### Pitfall 4: CSP too strict → blank app
The inline theme bootstrap (`layout.tsx:44`, `dangerouslySetInnerHTML`) plus Next.js hydration inline scripts require `script-src 'unsafe-inline'`. next/font self-hosts fonts (no external font domain). GitHub avatars need `img-src https://avatars.githubusercontent.com`; sanitized third-party README markdown renders arbitrary image hosts → `img-src` should include `https:` and `data:`. **Warning sign:** theming resets to default / avatars broken / README images blocked in console.

### Pitfall 5: `.dockerignore` currently ships the live DB into build layers
`.dockerignore` lacks `*.db*`, so `dev.db` (which holds the real `gho_` token) is copied into the image build context. HARD-10 must add `*.db*` (plus `.planning`, `knowledge`, `daily`). This is a real leak vector, not cosmetic.

## Code Examples

### HARD-04 — env-name fix (`src/lib/graph/sync/token.ts:27-30`)
```typescript
// Verified current (WRONG names):
const clientId = process.env.GITHUB_CLIENT_ID;
const clientSecret = process.env.GITHUB_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  throw new Error("GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET not configured");
}
// Fix — match the rest of the app (auth.ts:30-31). Optional back-compat fallback:
const clientId = process.env.GITHUB_ID ?? process.env.GITHUB_CLIENT_ID;
const clientSecret = process.env.GITHUB_SECRET ?? process.env.GITHUB_CLIENT_SECRET;
```
Also update `src/lib/graph/sync/__tests__/token.test.ts:25-26`, which sets `GITHUB_CLIENT_ID/SECRET` in `beforeEach` — switch to `GITHUB_ID/SECRET` (or add both if keeping the fallback).

### HARD-06 — FastAPI shared-secret dependency (applies to all 12 routes)
```python
# Source: FastAPI security docs pattern (APIKeyHeader) — add to python-agent/main.py
import os, secrets
from fastapi import Depends, HTTPException, Security
from fastapi.security import APIKeyHeader

_agent_token = os.environ.get("PYTHON_AGENT_TOKEN", "")
_api_key_header = APIKeyHeader(name="X-Agent-Token", auto_error=False)

def require_agent_token(provided: str = Security(_api_key_header)) -> None:
    if not _agent_token:
        raise HTTPException(status_code=503, detail="Agent token not configured")
    if not provided or not secrets.compare_digest(provided, _agent_token):
        raise HTTPException(status_code=401, detail="Invalid or missing X-Agent-Token")

# Apply globally so no route can forget it:
app = FastAPI(dependencies=[Depends(require_agent_token)])
# (or add `dependencies=[Depends(require_agent_token)]` per-route)
```
The 4 Next.js callers that must send `X-Agent-Token: process.env.PYTHON_AGENT_TOKEN`:
- `src/lib/graph/classifier/batch.ts:30` — POST `/api/classify-commits`
- `src/lib/ai/providers/gemini-cli.ts:12` — POST `/api/gemini/chat`
- `src/app/api/ai/cli-status/route.ts:4` — GET `/api/auth/status/*`
- `src/app/api/settings/claude-login/route.ts:12,31,64,82` — status/login/credentials/callback

**Credentials endpoint (`main.py:211`):** the global dependency already gates it; additionally consider requiring an explicit opt-in env flag (e.g. `ALLOW_CREDENTIAL_WRITE=1`) or removing it if the Docker `CLAUDE_OAUTH_CREDENTIALS` env-write path (`Dockerfile.agent:52-58`) already covers the need.

**Host binding:** leave `run.py` at `127.0.0.1` (bare-metal). In Docker keep `--host 0.0.0.0` (needed for the compose bridge) but stop *publishing* 8008 to the host (see HARD-07). Also drop `--reload` from the prod uvicorn command (`Dockerfile.agent:60`).

### HARD-09 — `next.config.ts` headers (pragmatic single-user CSP)
```typescript
// Add to the existing nextConfig object in next.config.ts
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",                 // avatars + sanitized README images
  "font-src 'self'",                              // next/font self-hosts
  "connect-src 'self'",
  "frame-ancestors 'none'",                       // review's stated minimum
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

headers: async () => [{
  source: "/(.*)",
  headers: [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
  ],
}],
```
`redirects()` and `images.remotePatterns` already exist in `next.config.ts:10-24` — merge `headers()` alongside them.

### HARD-11 — path sanitization (`src/app/api/repos/[id]/contents/route.ts:36-38`)
```typescript
// Current (raw interpolation):
const path = request.nextUrl.searchParams.get("path") || "";
const url = `https://api.github.com/repos/${owner}/${name}/contents/${path}${...}`;
// Fix: reject traversal, encode each segment (preserve legit slashes):
const rawPath = request.nextUrl.searchParams.get("path") || "";
const segments = rawPath.split("/").filter(Boolean);
if (segments.some((s) => s === "..")) {
  return NextResponse.json({ error: "Invalid path" }, { status: 400 });
}
const path = segments.map(encodeURIComponent).join("/");
```
For **HARD-11 fan-out cap** (`github/status/route.ts:18`): after `reposParam.split(",")`, cap length (e.g. `if (repos.length > 100) return 400`) and validate each entry matches `^[\w.-]+\/[\w.-]+$` before interpolating into `https://api.github.com/user/starred/${fullName}`. `github/analytics/route.ts` takes a single `owner`/`repo` pair (already `slice(0,20)` on deployment statuses) — add the same `owner/repo` shape validation. Also audit `src/app/api/github/content/route.ts` and `src/app/api/github/repos/contents/route.ts` for the same raw-path pattern.

## HARD-08 blast-radius map (verified)

**Centralized (fix once):** 52 routes go through `withGitHubSession` (`src/lib/with-github-session.ts:19,26`). Fixing the wrapper covers all of them.

**Direct `session.accessToken` readers to migrate (verified via grep):**
- API routes: `github/status`, `github/branches`, `github/commits`, `github/pulls`, `github/content`, `github/fork`, `github/star`, `github/issues/{comments,update,detail}`, `github/repos/{settings,collaborators,branch-protection}`, `github/pulls/[number]/comments/[commentId]/resolve`, `repos/[id]/{contents,readme,star,fork}`, `repos/{import,releases}`, `projects/[id]/repos`, `chat/[sessionId]/messages/stream`, `user-vault`, `import/{releases,following}` (following uses `requireAuthWithToken` then `session.accessToken!`).
- Libs/helpers: `src/lib/import-repos.ts:12,79`; `requireAuthWithToken` (`auth.ts:143`) itself.
- Server components: `(viewer)/[owner]/[repo]/{page,commits/page,branches/page,blob/[[...path]]/page}.tsx`, `(viewer)/[owner]/[repo]/pulls/new/page.tsx`.

**Client components are safe:** `useSession()` is used only in `user-menu.tsx` and `sidebar.tsx`, and neither reads `accessToken` (verified) — so no client feature depends on the token. This confirms HARD-08 is a pure server-side migration.

**Confirmed by official docs:** Auth.js states "the `session` callback's return value will be exposed to the client… be careful what you return here" and "session data returned to the client does not contain sensitive information such as… OAuth tokens." The current code violates this at `auth.ts:91`.

## HARD-05 auth-coverage proof

A full scan of `src/app/api/**/route.ts` for any reference to `auth()`/`requireAuth`/`withGitHubSession`/`session` found exactly **three** files with none:
- `auth/[...nextauth]/route.ts` — the NextAuth handler (correctly excluded by the success criterion)
- `collections/[id]/route.ts` — HARD-05 target
- `collections/[id]/repos/route.ts` — HARD-05 target

There is no hidden fourth orphan. Success Criterion 3 ("no route in `src/app/api/**` excluding the NextAuth handler lacks an auth check") is satisfied by fixing these two.

## HARD-07 / HARD-10 / HARD-12 specifics

**HARD-07 (`docker-compose.yml:33-36`, `Dockerfile.agent`):**
- Remove `- "7681:7681"` and `- "1024-1999:1024-1999"` from the `agent` service `ports`.
- Remove `8008:8008` publish too (app reaches agent internally as `http://agent:8008`); if the agent must be host-reachable for debugging, bind `127.0.0.1:8008:8008`.
- Change app publish `6809:6809` → `127.0.0.1:6809:6809` (behind the reverse proxy per HARD-12).
- In `Dockerfile.agent`: drop `ttyd -p 7681 bash &` from `start.sh` (`:59`) for prod (recommended) — or if kept, bind loopback + credential: `ttyd -i 127.0.0.1 -p 7681 -c user:$TTYD_PASS bash`. Also remove the ttyd build stage (`:16-20`) if fully removed. Drop `--reload` from uvicorn (`:60`).
- `docker-compose.dev.yml` only defines `searxng` (verified) — no ttyd/agent there; no change needed for dev.

**HARD-10:**
- `.dockerignore` add: `*.db*`, `.planning`, `knowledge`, `daily` (verify `knowledge`/`daily` dirs exist at repo root; add regardless). Current file has only `node_modules .next out build .git .env* Dockerfile* docker-compose* README.md WALKTHROUGH.md python-agent/venv python-agent/__pycache__`.
- Token rotation is a **runbook step** (no code): regenerate the client secret at `https://github.com/settings/developers` for the OAuth app, revoke the existing user grant / re-authenticate, update `GITHUB_SECRET` in `.env` and the deployment env. Document in the HARD-12 doc. (The DB sidecars were already untracked in the quick-wins pass; this is defense-in-depth.)

**HARD-12 deployment doc** (new file, e.g. `docs/deployment-remote.md`) must cover:
- Reverse proxy with automatic HTTPS (Caddy one-liner `reverse_proxy 127.0.0.1:6809`, or `tailscale serve https / http://127.0.0.1:6809`).
- Agent NOT exposed: internal docker network only, protected by `PYTHON_AGENT_TOKEN`.
- Env checklist: `AUTH_ALLOWED_GITHUB_LOGINS` (REQUIRED before exposure — enforced in `auth.ts:53`), `NEXTAUTH_SECRET`, `NEXTAUTH_URL=https://<domain>`, `AUTH_TRUST_HOST=true`, `GITHUB_ID/GITHUB_SECRET`, updated OAuth **callback URL** = `https://<domain>/api/auth/callback/github`, `AI_ENCRYPTION_KEY`, `PYTHON_AGENT_TOKEN`.
- Note the tailnet vs public-VPS distinction (tailscale funnel exposes publicly; plain serve stays on the tailnet).

## State of the Art

| Old Approach | Current Approach | Notes |
|--------------|------------------|-------|
| OAuth token on client session | Token stays in `Account` table, fetched server-side per request | Auth.js v5 explicitly warns against tokens in the session callback |
| Unauthenticated internal service | Shared-secret header (defense in depth even on private nets) | Docker bridge is not a trust boundary for a credentials-write endpoint |
| No CSP | CSP with `frame-ancestors 'none'` + `nosniff` + `Referrer-Policy` via `next.config.ts` `headers()` | Next.js 16 supports experimental SRI + nonce, but pragmatic `'unsafe-inline'` is fine single-user |

## Open Questions

1. **Does the `knowledge`/`daily` directory exist at repo root?** — HARD-10 lists them for `.dockerignore`; add them regardless (ignoring a non-existent path is a no-op). Low risk.
2. **Is `git` `--reload` uvicorn the only prod-inappropriate flag?** — Recommend the planner also confirm the agent isn't relying on `./python-agent:/app` volume mount for code (compose `:38`) in a way that conflicts with the baked-in `COPY` (`Dockerfile.agent:42`). Not a security blocker.
3. **Credentials endpoint: gate vs remove?** — Discretionary. Gating via the global secret is the minimum; removal is cleaner if the `CLAUDE_OAUTH_CREDENTIALS` env path suffices. Planner decides.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| TS Framework | vitest 4.1.0 |
| TS config | `vitest.config.ts` (present) |
| Quick run | `npm test` (→ `vitest run`) |
| Typecheck | `npx tsc --noEmit` (no npm script defined; review used typecheck) |
| Lint | `npm run lint` (→ `eslint`) |
| Python Framework | pytest >=8.0.0 + httpx `TestClient` |
| Python tests dir | `python-agent/tests/` (has `test_classify_commits.py`) |
| Python run | `cd python-agent && python -m pytest` |

### Phase Requirements → Test Map
| Req | Behavior | Test Type | Automated Command / Assertion | File Exists? |
|-----|----------|-----------|-------------------------------|-------------|
| HARD-04 | refresh reads `GITHUB_ID/SECRET` | unit | update `src/lib/graph/sync/__tests__/token.test.ts` to set `GITHUB_ID/SECRET`; `npm test -- token` | ✅ (edit existing) |
| HARD-05 | orphan collections routes 401 w/o session | unit/integration | new vitest asserting 401 when `auth()` mocked null; grep assertion: no `// TODO: auth` remains | ❌ Wave 0 |
| HARD-06 | agent rejects missing/bad `X-Agent-Token` | unit (pytest) | `python-agent/tests/test_agent_auth.py` using `TestClient` — 401 without header, 200 with; callers send header | ❌ Wave 0 |
| HARD-06 | credentials endpoint gated | unit (pytest) | assert `POST /api/auth/credentials` 401 without token | ❌ Wave 0 |
| HARD-07 | no ttyd / no wide ports published | grep assertion | assert `docker-compose.yml` has no `7681`/`1024-1999`; `start.sh` has no `ttyd` | manual/grep |
| HARD-08 | token absent from `/api/auth/session`; server routes still work | integration + grep | grep: zero `session.accessToken` outside `auth.ts`/helper; manual `curl /api/auth/session` shows no `accessToken`; viewer pages/routes still 200 | ❌ Wave 0 (grep) + manual |
| HARD-09 | headers present | integration/manual | `curl -I http://localhost:6809/` shows CSP/nosniff/Referrer-Policy; app renders (theme+avatars) | manual curl |
| HARD-10 | `.dockerignore` excludes db/planning | grep assertion | grep `.dockerignore` for `*.db*`,`.planning`,`knowledge`,`daily`; token rotation = manual runbook | grep + manual |
| HARD-11 | `..` path rejected; fan-out capped | unit | vitest: `path=../../etc` → 400; `repos=` >100 → 400; bad `owner/repo` → 400 | ❌ Wave 0 |
| HARD-12 | deployment doc exists & complete | manual review | doc includes TLS, agent-not-exposed, env checklist | manual |

### Sampling Rate
- **Per task commit:** targeted `npm test -- <file>` (TS) or `python -m pytest tests/test_<x>.py` (agent) + `npx tsc --noEmit` for touched TS.
- **Per wave merge:** `npm test` (full vitest) + `cd python-agent && python -m pytest` + `npm run lint`.
- **Phase gate:** full TS suite (254+ green) + full pytest + `npx tsc --noEmit` clean + manual `curl -I` header check + manual `curl /api/auth/session` (no token) before `/gsd:verify-work`.

### Wave 0 Gaps
- [ ] `python-agent/tests/test_agent_auth.py` — covers HARD-06 (TestClient, header present/absent/wrong; credentials-endpoint gate)
- [ ] `src/app/api/collections/[id]/__tests__/route.test.ts` (or equivalent) — covers HARD-05 (401 without session)
- [ ] `src/app/api/repos/[id]/contents/__tests__/route.test.ts` — covers HARD-11 path traversal (`..` → 400)
- [ ] `src/app/api/github/status/__tests__/route.test.ts` — covers HARD-11 fan-out cap + `owner/repo` validation
- [ ] Update `src/lib/graph/sync/__tests__/token.test.ts` — HARD-04 env names
- [ ] Grep-based assertions (can live in a small vitest or a CI shell step) — HARD-07/08/10 negative checks
- [ ] `PYTHON_AGENT_TOKEN` must be added to `.env.example`, `docker-compose.yml` (both `app` and `agent` env), and the deployment doc

## Sources

### Primary (HIGH confidence)
- Live source tree (all `file:line` references verified by direct Read/Grep): `src/lib/auth.ts`, `src/lib/graph/sync/token.ts`, `src/lib/with-github-session.ts`, `src/app/api/collections/[id]/**`, `src/app/api/repos/[id]/contents/route.ts`, `src/app/api/github/{status,analytics}/route.ts`, `python-agent/{main.py,run.py}`, `Dockerfile.agent`, `docker-compose.yml`, `docker-compose.dev.yml`, `.dockerignore`, `.env.example`, `next.config.ts`, `src/app/layout.tsx`, `src/middleware.ts`, `package.json`.
- `.agents/code-reviews/2026-07-03-comprehensive-review.md` — authoritative defect list.
- `.planning/milestones/v1.3-REQUIREMENTS.md`, `.planning/ROADMAP.md` (Phase 20 detail).
- [Auth.js — Migrating to v5 / Callbacks](https://authjs.dev/getting-started/migrating-to-v5) — session callback is client-exposed; tokens should not be returned.
- [Next.js — Content Security Policy guide](https://nextjs.org/docs/app/guides/content-security-policy) and [next.config headers](https://nextjs.org/docs/pages/api-reference/config/next-config-js/headers) — `async headers()` format.

### Secondary (MEDIUM confidence)
- WebSearch summaries on Next.js 16 CSP dev/prod split and Auth.js session exposure (corroborate the primary docs).

## Metadata

**Confidence breakdown:**
- Defect locations & fixes: HIGH — every `file:line` re-verified against the current tree.
- HARD-08 blast radius: HIGH — enumerated via exhaustive grep of `session.accessToken`/`withGitHubSession`.
- HARD-05 coverage proof: HIGH — full-tree scan found exactly the two expected orphans.
- CSP exact directives: MEDIUM — pragmatic recommendation; the precise allowlist (esp. `img-src` for README hosts) should be confirmed by loading the app with the header on and watching the console.
- Port-range necessity (Pitfall 2): MEDIUM — reasoned from the implemented flows; verify by testing a CLI login after removal.

**Research date:** 2026-07-07
**Valid until:** ~2026-08-07 (stack is stable; re-verify if Next.js/Auth.js are upgraded)
