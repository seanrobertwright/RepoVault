---
phase: 20-front-door-security
verified: 2026-07-07T18:45:07Z
status: passed
score: 9/9 must-haves verified
---

# Phase 20: Front-Door Security Verification Report

**Phase Goal:** RepoVault can be exposed on a tailnet/VPS as a single-user app without an unauthenticated attack surface — only the allowlisted user can authenticate, the Python agent and any dev shell are not reachable from the network, every API route enforces auth, and the browser session no longer carries a write-scoped GitHub token.

**Verified:** 2026-07-07T18:45:07Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | REST token refresh reads `GITHUB_ID`/`GITHUB_SECRET` (app-wide names), not the mismatched `GITHUB_CLIENT_ID/SECRET` | ✓ VERIFIED | `src/lib/graph/sync/token.ts:27-29` reads `process.env.GITHUB_ID ?? process.env.GITHUB_CLIENT_ID` (and SECRET equivalent); `token.test.ts` green |
| 2 | The two orphan collections routes require a session (401 without one) | ✓ VERIFIED | `src/app/api/collections/[id]/route.ts` (GET/PATCH/DELETE) and `.../repos/route.ts` (POST/DELETE) all call `auth()` and return 401 before any DB work; no `TODO: auth` remains |
| 3 | Python agent rejects every request without a valid `X-Agent-Token`, including the credentials-write endpoint | ✓ VERIFIED | `python-agent/main.py` applies `FastAPI(dependencies=[Depends(require_agent_token)])` globally (constant-time compare, fail-closed 503 if unset); `test_agent_auth.py` — 5/5 pass, incl. credentials + classify-commits gating |
| 4 | The prod Docker image has no root shell (ttyd) and no `--reload`; the agent is not published to the host | ✓ VERIFIED | `Dockerfile.agent` has no ttyd build stage, no `--reload`, `EXPOSE 8008` only; `docker-compose.yml` `agent` service has no `ports:` block at all |
| 5 | The app is bound to loopback behind a reverse proxy | ✓ VERIFIED | `docker-compose.yml` app service publishes `127.0.0.1:6809:6809` |
| 6 | `/api/auth/session` no longer carries a GitHub access token; every reader fetches it server-side | ✓ VERIFIED | `src/lib/auth.ts` `session()` callback only sets `session.user.id`, no `accessToken` assignment; `getGitHubAccessToken(userId)` helper added; `with-github-session.ts` and all migrated routes use it; `grep -r "session.accessToken" src` returns only `auth.ts` (server-side populate in `requireAuthWithToken`) and the 2 pre-existing `requireAuthWithToken`-based import consumers |
| 7 | Every response carries CSP (`frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy` | ✓ VERIFIED | `next.config.ts` `headers()` returns all four headers on `source: "/(.*)"`; human-verify checkpoint in 20-03 confirmed rendering + curl headers |
| 8 | Path traversal (`..`) and oversized/malformed GitHub fan-out requests are rejected with 400 before any outbound call | ✓ VERIFIED | `src/app/api/repos/[id]/contents/route.ts` rejects `..` segments and encodes remaining segments; `src/app/api/github/status/route.ts` caps at 100 + validates `owner/repo` shape; `src/app/api/github/analytics/route.ts` validates identifier shape via `withGitHubSession` |
| 9 | A deployment doc exists covering TLS termination, agent-not-exposed, env checklist, and OAuth rotation runbook | ✓ VERIFIED | `docs/deployment-remote.md` present, contains Caddy/tailscale serve TLS options, agent-isolation section, full env checklist (`AUTH_ALLOWED_GITHUB_LOGINS`, `PYTHON_AGENT_TOKEN`, etc.), and a numbered OAuth rotation runbook |

**Score:** 9/9 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/graph/sync/token.ts` | Reads GITHUB_ID/SECRET with legacy fallback | ✓ VERIFIED | Lines 27-29 confirmed; test green |
| `src/app/api/collections/[id]/route.ts` | Auth-guarded GET/PATCH/DELETE | ✓ VERIFIED | All 3 methods call `auth()` before try block |
| `src/app/api/collections/[id]/repos/route.ts` | Auth-guarded POST/DELETE | ✓ VERIFIED | Both methods call `auth()` |
| `src/app/api/repos/[id]/contents/route.ts` | Path-traversal-safe proxy | ✓ VERIFIED | `..` segment rejection + `encodeURIComponent`; also migrated to `getGitHubAccessToken` (20-04) |
| `.dockerignore` | Excludes DB/planning/knowledge/daily | ✓ VERIFIED | All 4 patterns present, unanchored |
| `python-agent/main.py` | Global X-Agent-Token dependency | ✓ VERIFIED | `require_agent_token` + `FastAPI(dependencies=[Depends(...)])`; fail-closed 503 |
| `python-agent/tests/test_agent_auth.py` | Proves header enforcement + credentials gate | ✓ VERIFIED | 5 tests, all pass (`pytest` run: 12 passed incl. this file) |
| `Dockerfile.agent` | ttyd-free, --reload-free | ✓ VERIFIED | No ttyd, no `--reload`, `EXPOSE 8008` only |
| `docker-compose.yml` | No wide host ports; PYTHON_AGENT_TOKEN in both services; app loopback-bound | ✓ VERIFIED | No agent `ports:` block; `PYTHON_AGENT_TOKEN=${PYTHON_AGENT_TOKEN:-}` in both `app` and `agent`; app publishes `127.0.0.1:6809:6809` |
| `next.config.ts` | Security headers on all routes | ✓ VERIFIED | CSP/nosniff/Referrer-Policy/X-Frame-Options via `headers()`, merged with existing `redirects`/`images` |
| `docs/deployment-remote.md` | Deployment guide + env checklist + rotation runbook | ✓ VERIFIED | All required content present |
| `src/lib/auth.ts` | `getGitHubAccessToken` helper; token-free session callback | ✓ VERIFIED | Helper exported; session callback has no `.accessToken =` |
| `src/lib/with-github-session.ts` | Wrapper fetches token via helper | ✓ VERIFIED | Uses `getGitHubAccessToken(session.user.id)`, no `session.accessToken` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `collections/[id]/route.ts` | `@/lib/auth auth()` | inline session null-check outside try | ✓ WIRED | Confirmed in all 3 methods |
| `repos/[id]/contents/route.ts` | GitHub contents URL | per-segment encodeURIComponent after `..` rejection | ✓ WIRED | Confirmed lines 40-47 |
| `src/lib/graph/classifier/batch.ts` | python-agent `/api/classify-commits` | X-Agent-Token header from env | ✓ WIRED | `grep` confirms header present |
| `python-agent/main.py FastAPI app` | every route | `dependencies=[Depends(require_agent_token)]` | ✓ WIRED | Confirmed at app construction; TestClient proves 401 across sampled routes |
| `next.config.ts headers()` | all routes (`source: /(.*)`) | async `headers()` returning CSP + nosniff + Referrer-Policy | ✓ WIRED | Confirmed; human-verify checkpoint approved |
| `with-github-session.ts` | Account table via `getGitHubAccessToken` | server-side lookup replacing `session.accessToken` | ✓ WIRED | Confirmed lines 26-34 |
| `auth.ts session callback` | client session | NO accessToken assignment | ✓ WIRED (absence confirmed) | Callback body only sets `session.user.id` |

### Requirements Coverage

Cross-referenced against `.planning/milestones/v1.3-REQUIREMENTS.md` (the project's actual v1.3 requirements file — not `.planning/REQUIREMENTS.md`).

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| HARD-04 | 20-01 | GITHUB_ID/SECRET name mismatch fixed in token.ts | ✓ SATISFIED | `token.ts:27-29`, test green |
| HARD-05 | 20-01 | Auth on two orphan collections routes | ✓ SATISFIED | Both route files, all 5 methods |
| HARD-06 | 20-02 | Agent binds 127.0.0.1 (bare-metal run.py) + shared-secret header on every route; credentials gated | ✓ SATISFIED | `run.py` binds 127.0.0.1:8008; global FastAPI dependency gates all routes incl. `/api/auth/credentials` |
| HARD-07 | 20-02 | ttyd removed; no wide port publishing; agent+app bound to loopback behind proxy | ✓ SATISFIED | `Dockerfile.agent` ttyd-free; `docker-compose.yml` no wide ports, app on 127.0.0.1:6809 |
| HARD-08 | 20-04 | GitHub token removed from client-visible session; server-side lookup only | ✓ SATISFIED | `auth.ts` session callback token-free; `getGitHubAccessToken` helper; 23 routes + 5 viewer pages + wrapper migrated |
| HARD-09 | 20-03 | Security headers in next.config.ts | ✓ SATISFIED | CSP/nosniff/Referrer-Policy present; human-verify approved |
| HARD-10 | 20-01 (file) + 20-03 (rotation) | dockerignore hardened + OAuth token rotated + rotation runbook | ✓ SATISFIED | `.dockerignore` has all 4 patterns; `docs/deployment-remote.md` §5 rotation runbook; 20-03 SUMMARY records user confirmed rotation at checkpoint |
| HARD-11 | 20-01 | Path encoding + repo-list caps on contents/status/analytics | ✓ SATISFIED | All three routes validated |
| HARD-12 | 20-03 | Reverse-proxy/HTTPS deployment doc | ✓ SATISFIED | `docs/deployment-remote.md` covers TLS, agent isolation, env checklist |

No orphaned requirements found — all 9 HARD-04..HARD-12 IDs are claimed by a plan's `requirements` frontmatter and all are checked off `[x]` in `.planning/milestones/v1.3-REQUIREMENTS.md`.

### Anti-Patterns Found

None. Scanned all phase-20-touched files (`token.ts`, both collections route files, `contents/route.ts`, `github/status/route.ts`, `github/analytics/route.ts`, `auth.ts`, `with-github-session.ts`, `next.config.ts`, `python-agent/main.py`, `python-agent/run.py`, `Dockerfile.agent`, `docker-compose.yml`) for `TODO|FIXME|XXX|PLACEHOLDER` — zero matches. `grep -rn "TODO: auth" src/app/api/collections` returns nothing.

### STATE.md / Requirements-Tracking Integrity Check

Per the request to double-check the two flagged tooling issues from execution:

- **`.planning/STATE.md` frontmatter:** Parsed successfully as valid YAML (verified programmatically via `js-yaml`). Fields (`gsd_state_version`, `milestone`, `status`, `stopped_at`, `last_updated`, `last_activity`, `progress`) are all well-formed. No corruption present in the current file.
- **`.planning/milestones/v1.3-REQUIREMENTS.md`:** HARD-04 through HARD-12 (all 9 IDs) are present and checked `[x]` under the "Phase 20 — Front-Door Security" section, matching the actual code state verified above. No stale/incorrect checkmarks found (each corresponds to a real, verified code change).
- **`.planning/config.json`** shows as modified in `git status` but `git diff` produces no content diff — this is a line-ending (LF/CRLF) artifact only, confirmed valid JSON. Not a tracking-corruption concern.
- The executors' concern about manual repair appears to have been successfully resolved before this verification ran; the files are currently consistent with the actual codebase state.

### Human Verification Required

None outstanding. The one human-verify checkpoint in this phase (20-03 Task 3: headers render + rendering/rotation confirmation) was already completed and approved during execution per the 20-03-SUMMARY.md record ("approved" — headers verified rendering correctly and OAuth secret rotation confirmed).

### Test Suite Confirmation (run during this verification)

- `npx vitest run` (full suite): **264/264 passed**
- `cd python-agent && python -m pytest tests/ -q`: **12/12 passed**
- `npx tsc --noEmit`: clean, no errors
- Scan of all 123 `src/app/api/**/route.ts` files for any handler lacking an auth reference: only `src/app/api/auth/[...nextauth]/route.ts` (the NextAuth handler itself, expected to be unauthenticated) has no auth check — no gap.

### Gaps Summary

No gaps. All 9 observable truths verified, all required artifacts present and substantive, all key links wired, all 9 HARD-04..HARD-12 requirements satisfied and correctly reflected in `v1.3-REQUIREMENTS.md`, full test suites green, `tsc` clean, and no anti-patterns found in touched files. The phase goal — safe internet-reachable single-user exposure with an allowlisted sign-in, no unauthenticated Python agent/dev-shell surface, auth on every API route, and no client-visible write-scoped GitHub token — is achieved in the actual codebase, not merely claimed in SUMMARY.md.

---

*Verified: 2026-07-07T18:45:07Z*
*Verifier: Claude (gsd-verifier)*
