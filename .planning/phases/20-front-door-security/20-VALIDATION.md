---
phase: 20
slug: front-door-security
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-07
---

# Phase 20 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Populated by gsd-planner from 20-RESEARCH.md "## Validation Architecture".

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest (unit/route), pytest (python-agent), manual curl (agent/headers) |
| **Config file** | vitest.config.ts, python-agent/pytest.ini |
| **Quick run command** | `npx vitest run src/lib/graph src/app/api/collections` |
| **Full suite command** | `npx vitest run && npx tsc --noEmit` |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run the quick run command scoped to touched files
- **After every plan wave:** Run the full suite command
- **Before `/gsd:verify-work`:** Full suite green + `npm run build` clean
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

*One row per task, mapped to HARD-04…12. New test files are created within the owning task (test-alongside); grep assertions are runnable in a shell step.*

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 20-01-T1 | 01 | 1 | HARD-04 | unit | `npx vitest run src/lib/graph/sync/__tests__/token.test.ts` | ✅ edit existing | ⬜ pending |
| 20-01-T2 | 01 | 1 | HARD-05 | route | `npx vitest run src/app/api/collections/[id]/__tests__/route.test.ts` | ❌ create in-task | ⬜ pending |
| 20-01-T3 | 01 | 1 | HARD-11 | route | `npx vitest run src/app/api/repos/[id]/contents/__tests__/route.test.ts src/app/api/github/status/__tests__/route.test.ts` | ❌ create in-task | ⬜ pending |
| 20-01-T4 | 01 | 1 | HARD-10 | grep | `grep -q '^\*\.db\*$' .dockerignore && grep -q '^\.planning$' .dockerignore` | n/a | ⬜ pending |
| 20-02-T1 | 02 | 1 | HARD-06 | pytest | `cd python-agent && python -m pytest tests/test_agent_auth.py -q` | ❌ create in-task | ⬜ pending |
| 20-02-T2 | 02 | 1 | HARD-06 | grep + tsc | `grep -rl "X-Agent-Token" <4 callers> \| wc -l` == 4; `npx tsc --noEmit` | n/a | ⬜ pending |
| 20-02-T3 | 02 | 1 | HARD-07 | grep | `! grep -q "7681" docker-compose.yml && ! grep -q "1024-1999" docker-compose.yml && ! grep -q "ttyd" Dockerfile.agent` | n/a | ⬜ pending |
| 20-03-T1 | 03 | 1 | HARD-09 | grep + tsc | `grep -q "Content-Security-Policy" next.config.ts && npx tsc --noEmit` | n/a | ⬜ pending |
| 20-03-T2 | 03 | 1 | HARD-12, HARD-10 | grep | `test -f docs/deployment-remote.md && grep -q "AUTH_ALLOWED_GITHUB_LOGINS" docs/deployment-remote.md` | n/a | ⬜ pending |
| 20-03-T3 | 03 | 1 | HARD-09, HARD-10 | manual | `curl -I http://localhost:6809/` shows CSP/nosniff/Referrer-Policy; rotation confirmed | n/a | ⬜ manual |
| 20-04-T1 | 04 | 2 | HARD-08 | unit + tsc | `npx vitest run src/lib/auth.getGitHubAccessToken.test.ts && npx tsc --noEmit` | ❌ create in-task | ⬜ pending |
| 20-04-T2a | 04 | 2 | HARD-08 | grep + tsc | `grep -rl "session.accessToken" src/app/api/github` empty; `npx tsc --noEmit && npx vitest run src/app/api/github/status/__tests__/route.test.ts` | n/a | ⬜ pending |
| 20-04-T2b | 04 | 2 | HARD-08 | grep + tsc | `grep -rl "session.accessToken" src/app/api` shows only requireAuthWithToken routes; `npx tsc --noEmit && npx vitest run src/app/api/repos/[id]/contents/__tests__/route.test.ts` | n/a | ⬜ pending |
| 20-04-T3 | 04 | 2 | HARD-08 | grep + suite | `grep -rc "session.accessToken" 'src/app/(viewer)'` == 0; `npx vitest run` | n/a | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

**Sampling continuity check:** No run of 3 consecutive tasks lacks an automated verify — every task above (including the split 20-04-T2a/T2b) has a grep/test/tsc command. ✅

---

## Wave 0 Requirements

*Test files that must exist for automated verification. All are small enough to be created within the owning task (test-alongside) since every task lands in Wave 1 or the Wave-2 refactor — there is no earlier wave to host them. Each is listed as a MISSING-until-created scaffold.*

- [ ] `src/app/api/collections/[id]/__tests__/route.test.ts` — HARD-05 (401 without session for GET/PATCH/DELETE + POST/DELETE repos). Created in 20-01-T2.
- [ ] `src/app/api/repos/[id]/contents/__tests__/route.test.ts` — HARD-11 path traversal (`path=../../etc` → 400). Created in 20-01-T3.
- [ ] `src/app/api/github/status/__tests__/route.test.ts` — HARD-11 fan-out cap (>100 → 400) + `owner/repo` shape (bad → 400). Created in 20-01-T3.
- [ ] `src/lib/graph/sync/__tests__/token.test.ts` — HARD-04 env-name switch to GITHUB_ID/SECRET. Edited in 20-01-T1 (already exists).
- [ ] `python-agent/tests/test_agent_auth.py` — HARD-06 (401 without X-Agent-Token; 200 with; credentials-endpoint gated). Created in 20-02-T1.
- [ ] `src/lib/auth.getGitHubAccessToken.test.ts` — HARD-08 helper returns Account.access_token / null. Created in 20-04-T1.
- [ ] Grep-based negative assertions (shell) — HARD-07 (no 7681/1024-1999/ttyd/--reload), HARD-08 (no accessToken in session callback; no `session.accessToken` under src/app/api/github after T2a nor in the T2b routes after T2b), HARD-10 (.dockerignore excludes). Embedded in the owning task `<verify>`/`<acceptance_criteria>`.

**PYTHON_AGENT_TOKEN plumbing (config Wave 0):** added to `.env.example` (20-02-T2), `docker-compose.yml` app + agent env (20-02-T3), and the deployment doc (20-03-T2).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Docker port range no longer published | HARD-07 | Requires docker compose config inspection | `docker compose config` shows no `1024-1999`/`7681` mapping |
| Security headers present + app renders | HARD-09 | Needs a running server + browser render check | `curl -I http://localhost:6809/` shows CSP/nosniff/Referrer-Policy; theme + avatars + README images render |
| Token absent from client session | HARD-08 | Needs a live logged-in session | `curl -s http://localhost:6809/api/auth/session` returns JSON with no `accessToken` field |
| GitHub OAuth token rotated | HARD-10 | External (GitHub OAuth app) action | Old secret revoked in GitHub app settings; new `GITHUB_SECRET` in `.env` |
| Reverse-proxy/HTTPS deployment doc | HARD-12 | Documentation deliverable | Doc file exists with TLS + agent-not-exposed + env checklist |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 60s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved
