---
phase: 21-foundation-correctness-cost-safety
plan: 02
subsystem: search
tags: [github-rest, rate-limit, react, client-component, countdown, chart-4, next-app-router]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    provides: "githubFetch + GitHubApiError.rateLimitReset (epoch seconds) on the REST search/trending path"
provides:
  - "Typed RepoFetchResult union { ok:true, repos } | { ok:false, rateLimited:true, resetAt } — searchGitHubRepos / fetchTrendingByTimeWindow / fetchTrendingRepos no longer silently return [] on 403/429"
  - "Search + trending API routes forward { rateLimited, resetAt } (HTTP 200) instead of an ambiguous empty list"
  - "Shared RateLimitNotice client component — SSR-safe, drift-free live countdown, chart-4 warning tone, wired into both the search Repositories tab and the trending panel"
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "resetAt stays epoch SECONDS through the lib + route JSON; the *1000 to ms happens ONCE, inside RateLimitNotice (Pitfall 2 — a missed/duplicated *1000 gives a ~0ms or ~50-year countdown)"
    - "Drift-free countdown: recompute Math.max(0, resetMs - Date.now()) each tick against the wall clock rather than decrementing a stored counter (survives tab-throttling); clear the interval on unmount AND at 0"
    - "SSR-safe client countdown: gate the first Date.now() behind a `mounted` flag so the server render and the initial client render agree (render 'shortly' until mounted)"
    - "Three-way result distinction in a panel: rate-limited (chart-4, recoverable) vs genuine-empty (muted) vs genuine-error (destructive) — never collapse a recoverable limit into an empty list"

key-files:
  created:
    - "src/components/rate-limit-notice.tsx"
  modified:
    - "src/lib/github.ts"
    - "src/app/api/trending/route.ts"
    - "src/app/api/search/route.ts"
    - "src/app/(dashboard)/search/search-client.tsx"
    - "src/app/(dashboard)/trending/trending-client.tsx"
    - "src/lib/__tests__/github.test.ts"

key-decisions:
  - "trending-client keeps a NEW `trendingRateLimit` state (nullable epoch seconds) deliberately separate from the pre-existing `rateLimited` boolean that governs the per-card star/fork status buttons — conflating them would have coupled the panel-level notice to the per-card control state"
  - "The notice is a single shared component used by BOTH panels (UI-SPEC §Scope) to prevent copy/tone/timing divergence; variant prop only swaps padding (search py-12 / trending py-16)"
  - "resetAt multiplication to ms lives only in the component; lib and routes pass epoch seconds untouched"

patterns-established:
  - "RateLimitNotice: reusable chart-4 recoverable-degraded-state surface with a live retry-at countdown and an elapsed 'Try again' action (no auto-refetch)"

requirements-completed: [FOUND-05]

# Metrics
duration: ~15min (verify + commit of the crashed agent's uncommitted UI work)
completed: 2026-07-07
tasks: 3
files: 6
status: complete
---

# Phase 21 Plan 02: Rate-Limit Typed Result + User-Visible Notice Summary

Replaced the silent `return []` rate-limit fallback on the REST search/trending path (`github.ts`) with a typed `{ ok:false, rateLimited:true, resetAt }` union, threaded it through the search and trending API routes, and rendered the one user-visible surface of this phase — an inline chart-4 warning notice with a live retry-at countdown, distinct from genuine-empty and genuine-error.

## What Was Built

### Task 1 — Typed rate-limit result in github.ts + route threading (FOUND-05 data contract)
- Introduced a `RepoFetchResult` union `{ ok:true, repos } | { ok:false, rateLimited:true, resetAt }`; `searchGitHubRepos` / `fetchTrendingByTimeWindow` / `fetchTrendingRepos` return the rate-limited variant on `GitHubApiError` 403/429 (with `resetAt = err.rateLimitReset`, epoch seconds — no `*1000` in the lib) instead of `[]`.
- `src/app/api/trending/route.ts` and `src/app/api/search/route.ts` forward `{ rateLimited:true, resetAt }` (HTTP 200) when the lib returns the rate-limited variant; success shape otherwise unchanged.
- `src/lib/__tests__/github.test.ts` (created): 4 fixtures — 403 → `{ ok:false, rateLimited:true, resetAt }` for both search and trending, happy path → `{ ok:true, repos }`, and `resetAt` stays epoch seconds.
- Commits: `3e2ba7d` (RED test), `e369422` (GREEN — github.ts + routes).

### Task 2 — RateLimitNotice component + wire into both panels
- Created `src/components/rate-limit-notice.tsx` (`"use client"`): SSR-safe (`mounted` gate), drift-free countdown (recompute vs `Date.now()` each tick, `clearInterval` on unmount AND at 0), chart-4 warning tone via tokens only (no hardcoded/destructive colors), `resetAt * 1000` conversion isolated here. Countdown format `{mm:ss}` <1h / `{H}h {mm}m` ≥1h / `{ss}s` <1min; elapsed state offers a "Try again" action re-running the existing fetch with no auto-refetch.
- `search-client.tsx`: renders the notice on `data.rateLimited` before the empty/error branches, `onRetry` re-runs the tab's query.
- `trending-client.tsx`: new `trendingRateLimit` state (nullable epoch seconds, distinct from the per-card `rateLimited`), clears lists/meta and stores `resetAt` on a rate-limited response, renders the notice in place of the `explore.length === 0` empty-state.
- Commit: `070d093`.

### Task 3 — Human visual-verify checkpoint (blocking)
- Approved by the user: notice renders in chart-4 tone (not red, not muted), live `mm:ss` countdown ticks without jitter, distinct from empty/error, elapsed shows "Try again" with no auto-refetch, correct across all 6 synthwave themes.

## Deviations from Plan

### Execution-context note (not a code deviation)
- Tasks 1 was committed by the original 21-02 agent before it was terminated at a session limit. Task 2's UI work (the three files above) was left **uncommitted in the working tree** when that agent died — it never reached its own checkpoint. On session resume, the orchestrator re-verified the uncommitted work against Task 2's full acceptance criteria (9/9 grep checks + `tsc` + `github.test.ts` + full suite + `next build`, all green) and committed it as `070d093`, then ran the Task 3 human checkpoint. No code was changed during recovery — the crashed agent's output was verified-as-is, not rewritten.

### Out-of-scope change left untouched
- A stray one-line `secret:` addition in `src/lib/auth.ts` was present in the working tree; it belongs to no Phase 21 task and was deliberately **not** included in this plan's commits (resolved separately by the user).

## Scope Boundary Respected
Touched only owned files: `src/lib/github.ts`, `src/app/api/trending/route.ts`, `src/app/api/search/route.ts`, `src/app/(dashboard)/search/search-client.tsx`, `src/app/(dashboard)/trending/trending-client.tsx`, `src/components/rate-limit-notice.tsx`, `src/lib/__tests__/github.test.ts`.

## Verification
- Task 2 grep acceptance: 9/9 pass (`"use client"`, setInterval=1, clearInterval=2, text-chart-4≥1, destructive/hex=0, `* 1000`≥1, exact heading=1, RateLimitNotice in both panels=2 each).
- `npx tsc --noEmit` → clean.
- `npx vitest run src/lib/__tests__/github.test.ts` → 4/4 green.
- Full suite `npx vitest run` → 60 files / 278 tests green (above the 254+ floor).
- `npx next build` → succeeds (full route tree incl. `/search`, `/trending`).
- Human checkpoint (Task 3) → approved.

## Known Stubs
None.

## Self-Check: PASSED
- Created file exists: `src/components/rate-limit-notice.tsx` — FOUND.
- Commits exist: 3e2ba7d, e369422, 070d093 — FOUND.
- FOUND-05 marked complete in `.planning/milestones/v1.3-REQUIREMENTS.md`.
