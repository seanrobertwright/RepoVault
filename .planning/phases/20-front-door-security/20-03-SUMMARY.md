---
phase: 20-front-door-security
plan: 03
subsystem: infra
tags: [nextjs, csp, security-headers, deployment, docker, oauth, tailscale, caddy]

# Dependency graph
requires:
  - phase: 20-front-door-security
    provides: token.ts env-name fix (20-01), agent auth (20-02 wave), other HARD-04..08 fixes landing in parallel plans
provides:
  - CSP + security headers (frame-ancestors 'none', nosniff, Referrer-Policy, X-Frame-Options) on every route
  - docs/deployment-remote.md — reverse-proxy TLS guide, agent isolation notes, required env checklist, GitHub OAuth rotation runbook
affects: [21-foundation-correctness, deployment-operations]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pragmatic (non-nonce) CSP for a single-user app: script-src 'unsafe-inline' kept for the inline theme-bootstrap script in layout.tsx, img-src widened to https: for GitHub avatars + arbitrary README image hosts"
    - "Deployment doc as the single source of truth for pre-exposure checklist (env vars) + manual security runbooks (OAuth rotation) that can't be automated"

key-files:
  created: [docs/deployment-remote.md]
  modified: [next.config.ts]

key-decisions:
  - "CSP is pragmatic/unsafe-inline, not nonce-based — required by the inline theme script and simplest for a single-user threat model (per 20-RESEARCH.md State of the Art table)"
  - "Deployment guide documents Caddy and tailscale serve as the two reverse-proxy options, explicitly stating TLS must never terminate in Next.js"
  - "OAuth token rotation is documented as a manual runbook (HARD-10 manual half) rather than code — no automatable fix exists for a third-party dashboard action"

patterns-established:
  - "headers() merged into existing nextConfig object alongside redirects()/images — established as the pattern for future Next.js config additions in this repo"

requirements-completed: [HARD-09, HARD-10, HARD-12]

# Metrics
duration: ~10min active work (elapsed wall-clock ~2h33m including human-verify checkpoint wait)
completed: 2026-07-07
---

# Phase 20 Plan 03: Front-Door Security — Headers + Deployment Doc Summary

**CSP/security headers merged into next.config.ts (HARD-09) plus a new docs/deployment-remote.md covering reverse-proxy TLS, agent isolation, the pre-exposure env checklist, and the GitHub OAuth rotation runbook (HARD-10 manual half + HARD-12)**

## Performance

- **Duration:** ~10 min active execution (wall-clock elapsed ~2h33m, majority spent waiting on the human-verify checkpoint)
- **Started:** 2026-07-07T15:51:35Z
- **Completed:** 2026-07-07T18:24:13Z
- **Tasks:** 3 (2 auto + 1 checkpoint)
- **Files modified:** 2 (1 created, 1 modified)

## Accomplishments
- `next.config.ts` now emits `Content-Security-Policy` (with `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` on every route, while preserving the existing `redirects()` and `images.remotePatterns` config.
- New `docs/deployment-remote.md` documents the full remote-deployment story: TLS termination via Caddy or `tailscale serve` (app stays loopback-bound at `127.0.0.1:6809`), agent isolation (no published ports, `PYTHON_AGENT_TOKEN` shared secret), the mandatory pre-exposure env checklist (`AUTH_ALLOWED_GITHUB_LOGINS`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `AUTH_TRUST_HOST`, `GITHUB_ID`/`GITHUB_SECRET`, `AI_ENCRYPTION_KEY`, `PYTHON_AGENT_TOKEN`), the updated OAuth callback URL, the GitHub OAuth token rotation runbook, and the tailnet-vs-public-VPS/funnel distinction.
- Human-verify checkpoint approved: headers confirmed present and non-breaking (theme/avatars/README images render correctly), and GitHub OAuth secret rotation confirmed.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add security headers to next.config.ts (HARD-09)** - `c4ed2d5` (feat)
2. **Task 2: Write reverse-proxy/HTTPS deployment doc + rotation runbook (HARD-12 + HARD-10 manual)** - `2db3c7b` (docs)
3. **Task 3: Human-verify headers render + rotation confirmed** - checkpoint, no code commit (user approved: "approved" — headers verified rendering correctly and OAuth secret rotation confirmed)

**Plan metadata:** (recorded in this final commit)

## Files Created/Modified
- `next.config.ts` - Added `csp` const + `headers()` alongside existing `redirects()`/`images` config
- `docs/deployment-remote.md` - New: TLS reverse-proxy guide, agent isolation, env checklist, OAuth rotation runbook, tailnet vs public VPS

## Decisions Made
- Pragmatic `'unsafe-inline'` CSP chosen over nonce-based CSP — required by the inline theme-bootstrap script in `layout.tsx:44` and appropriate for the single-user threat model (per research recommendation).
- `img-src 'self' data: https:` chosen (rather than allowlisting only `avatars.githubusercontent.com`) because sanitized README markdown renders arbitrary image hosts.
- Deployment doc presents both Caddy and `tailscale serve` as first-class TLS options rather than picking one, since the user's exposure choice (tailnet-only vs public VPS) determines which fits.

## Deviations from Plan

None - plan executed exactly as written. Both tasks' automated verification (grep assertions + `npx tsc --noEmit`, and the doc content greps) passed on first attempt.

## Issues Encountered
None.

## User Setup Required

None - no new environment variables or dashboard configuration introduced by this plan beyond what's now documented in `docs/deployment-remote.md` for future remote-exposure setup. The GitHub OAuth secret rotation (HARD-10 manual step) was confirmed done by the user at the Task 3 checkpoint.

## Next Phase Readiness
- HARD-09, HARD-10 (manual half), and HARD-12 are complete for this plan's scope.
- `docs/deployment-remote.md` is ready to serve as the reference doc when the app is actually exposed to a tailnet or VPS in a future phase.
- No blockers for subsequent Phase 20 plans (20-02, 20-04) or Phase 21.

---
*Phase: 20-front-door-security*
*Completed: 2026-07-07*

## Self-Check: PASSED

- FOUND: next.config.ts
- FOUND: docs/deployment-remote.md
- FOUND: .planning/phases/20-front-door-security/20-03-SUMMARY.md
- FOUND commit: c4ed2d5
- FOUND commit: 2db3c7b
