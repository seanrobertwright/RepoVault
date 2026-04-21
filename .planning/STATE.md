---
gsd_state_version: 1.0
milestone: v1.2
milestone_name: GitGowen
status: in-progress
stopped_at: Completed 17-01-PLAN.md
last_updated: "2026-04-21T20:35:00.000Z"
last_activity: "2026-04-21 — 17-01 complete: classifier schema (CommitClassification.status, UserSettings.aiDailyCapCents, AIUsage(createdAt) index) + haiku-4.5 pricing + POST /api/classify-commits (Pydantic-validated, Langfuse-traced, retry-once) + pytest harness; 6min, 4 commits, 12 new tests (6 vitest + 6 pytest). Wave 1 gate green; unblocks 17-02 and 17-03 in parallel."
progress:
  total_phases: 4
  completed_phases: 1
  total_plans: 7
  completed_plans: 5
  percent: 71
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-04-18)

**Core value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves
**Current focus:** v1.2 GitGowen — Phase 16 Data Layer + Sync Foundation (ready to plan)

## Current Position

Phase: 17 of 19 (AI Commit Classifier) — IN PROGRESS (1/3 plans)
Plan: 2 of 3 — 17-01 complete (Wave 1 contracts landed); next up Wave 2 — 17-02 (orchestrator) and 17-03 (UI/settings) can execute in parallel
Status: Phase 17 in progress
Last activity: 2026-04-21 — 17-01 complete: classifier schema (CommitClassification.status, UserSettings.aiDailyCapCents, AIUsage(createdAt) index) + haiku-4.5 pricing + POST /api/classify-commits (Pydantic-validated, Langfuse-traced, retry-once) + pytest harness; 6min, 4 commits, 12 new tests (6 vitest + 6 pytest). Wave 1 gate green; unblocks 17-02 and 17-03 in parallel.

**Paused:** v1.1 UI Consistency — Phase 15 stopped at 9/10 plans (last activity 2026-03-25). Not formally closed.

Progress: [███░░░░░░░] 33% of Phase 17 (1/3 plans complete); v1.2 overall ~31% (5/16 phase-plans)

## Performance Metrics

**Velocity:**
- Total plans completed: 31
- Average duration: 5.2min
- Total execution time: 2.7 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 07-infrastructure-fixes | 2 | 7min | 3.5min |
| 08-in-pane-file-viewer | 3 | 15min | 5.0min |
| 09-viewer-consistency-and-card-styling | 2 | 11min | 5.5min |
| 10-thegridcn-ui-refactor-and-theming | 5 | 30min | 6.0min |
| 11-sorting-and-auto-github-sync | 4 | 18min | 4.5min |
| 12-configurable-glow-intensity | 2 | 11min | 5.5min |
| 13-robust-documentation | 3 | 16min | 5.3min |
| 14-login-screen-refactor | 3 | 17min | 5.7min |
| 15-missing-github-viewer-tabs | 7 | 31min | 4.4min |

**Recent Trend:**
- Last 5 plans: 15-03 (5min), 15-05 (7min), 15-06 (7min), 15-08 (8min), 15-07 (6min)
- Trend: stable

*Updated after each plan completion*
| Phase 16-data-layer-sync-foundation P01 | 7min | 3 tasks | 13 files |
| Phase 16-data-layer-sync-foundation P03 | 5min | 2 tasks | 9 files |
| Phase 16-data-layer-sync-foundation P02 | 11min | 2 tasks | 22 files |
| Phase 16-data-layer-sync-foundation P04 | 10min | 2 tasks | 17 files |
| Phase 17-ai-commit-classifier P01 | 6min | 2 tasks | 11 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work (v1.2 GitGowen):

- [v1.2 Research]: REST-first for bulk commit sync, GraphQL only for per-commit PR enrichment (SUMMARY.md tension 1) — GraphQL point-budget exhaustion + silent 200-OK partial data
- [v1.2 Research]: Explicit `CommitParent` join table with `parentIndex` — required for octopus merges (N>2 parents), first-parent trunk preservation, and `createMany({skipDuplicates})` efficiency
- [v1.2 Research]: Hand-rolled pvigier-style pure-TS layout engine in `src/lib/graph/layout/` with zero Pixi/React imports — d3-dag rejected (freezes at target scale, issue #68)
- [v1.2 Research]: SQLite `SyncJob` + `queueMicrotask` for background sync — NO Redis, NO BullMQ, NO external daemon (local-only constraint)
- [v1.2 Research]: Pixi leak-free pattern — `AbortController`-guarded `app.init()` + `destroy(true, {children, texture, textureSource})` on unmount, under `dynamic({ssr: false})`
- [v1.2 Research]: AI taxonomy — 11 types (`feat, fix, refactor, perf, docs, test, build, ci, chore, security, revert`) + 5 domains (`auth, db, ui, api, infra`); `temperature=0`, pinned model, cached per-SHA forever via `classifyingVersion`
- [v1.2 Research]: `enableAiExplanations` default OFF — on-demand 1-line summary when drawer opens, never batched unless toggled on
- [v1.2 Research]: `cachedGitHubGraphQL` is a sibling helper to `cachedGitHubFetch` (query-body-hash keyed) — do NOT layer onto the existing REST cache
- [v1.2 Roadmap]: 4 phases (16-19) derived from requirement categories — Phase 16 (DATA+SYNC), Phase 17 (CLASS+SETTING-01), Phase 18 (LAYOUT), Phase 19 (GRAPH+DRAWER+SETTING-02)
- [v1.2 Roadmap]: Parallelization — Phase 18 can start Day 0 with Phase 16 A1 (biggest schedule lever); Phase 17 unblocks after A1; Phase 19 requires 16+18, benefits from but is not blocked by 17
- [Phase 16-data-layer-sync-foundation]: 16-01: PRAGMA journal_mode=WAL on sibling libsql client (DB-header persistent); synchronous/busy_timeout via prisma.$executeRawUnsafe on adapter's own connection
- [Phase 16-data-layer-sync-foundation]: 16-01: cachedGitHubGraphQL cache key = graphql:{sha256(normalizedQuery + sortedVarsJSON)} — sibling to cachedGitHubFetch, not a wrapper
- [Phase 16-data-layer-sync-foundation]: 16-01: GitTag named distinctly from existing Tag (user labels); CommitParent explicit join table with parentIndex for octopus merges
- [Phase 16-data-layer-sync-foundation]: 16-03: rateLimitReset (REST) is epoch SECONDS from header; rateLimitResetAt (GraphQL) is epoch MS converted in cache helper — Plan 04 must call separate helpers
- [Phase 16-data-layer-sync-foundation]: 16-03: single PQueue({concurrency:4}) singleton caps REST+GraphQL together (SYNC-11); pauseUntil no-op when already paused prevents stacked setTimeout callbacks
- [Phase 16-data-layer-sync-foundation]: 16-02: persistCommits uses raw INSERT OR IGNORE via $executeRawUnsafe — libsql adapter rejects createMany({skipDuplicates:true}); semantically equivalent against Commit.sha and CommitParent composite PK
- [Phase 16-data-layer-sync-foundation]: 16-02: vitest fileParallelism=false — libsql adapter serializes writes at connection level; concurrent test files deadlock despite busy_timeout=5000
- [Phase 16-data-layer-sync-foundation]: 16-02: all sync fetchers accept injected fetcher: typeof cachedGitHubFetch — keeps Plans 02/03 file-disjoint; Plan 04 wires Plan 03's queueFetch
- [Phase 16-data-layer-sync-foundation]: 16-04: instrumentation.ts moved to repo root (Pitfall 6) — merged existing OTel setup with recoverOrphanedJobs sweep; src/instrumentation.ts deleted
- [Phase 16-data-layer-sync-foundation]: 16-04: CachedFetchResult.link: string | null added (required field) — estimateCommitCount needs the Link header; 3 existing test mocks updated
- [Phase 16-data-layer-sync-foundation]: 16-04: graphStalenessMs=0 Never sentinel implemented in shouldAutoSync (not deferred); missing UserSettings falls back to 300_000 default
- [Phase 17-ai-commit-classifier]: 17-01: Migration applied via scripts/apply-migration-17-01.mjs (libsql direct) — prisma migrate deploy blocked by dev-server WAL lock; helper records migration in _prisma_migrations so CLI stays in sync
- [Phase 17-ai-commit-classifier]: 17-01: __test__ export pattern (const __test__ = { estimateCost }) exposes private helpers for Vitest without widening public API
- [Phase 17-ai-commit-classifier]: 17-01: CommitType/Domain are Pydantic Literal enums at module scope — single source of truth reused across ClassifyRequest + ClassifyResult; 422 on invalid enum before LLM is invoked

### Pending Todos

None yet.

### Roadmap Evolution

- Phase 10 added: TheGridCN UI Refactor and Theming
- Phase 11 added: Sorting and Auto GitHub Sync
- Phase 12 added: Configurable Glow Intensity
- Phase 13 added: Robust Documentation
- Phase 14 added: Login Screen Refactor
- Phase 15 added: Missing GitHub Viewer Tabs, User Vault, AI Improvements, Issue/PR Slideout
- v1.1 paused at Phase 15 (9/10 plans, 2026-03-25)
- Phases 16-19 added: v1.2 GitGowen (2026-04-18)

### Blockers/Concerns

- [v1.2 Phase 16 Open Q]: Incremental-sync cadence (tab-open? 5-min interval? on-demand?) — resolve during Phase 16 UX review
- [v1.2 Phase 18 Open Q]: Layout persistence invalidation policy on `unreachable=true` — lock-and-append vs recompute; resolve at Phase 18 research
- [v1.2 Phase 19 Open Q]: 2,000-commit initial-render cap — setting, hard limit, or scroll-triggered? Resolve during Phase 19 UX
- [v1.1 Paused]: Phase 15-10 (final verification) deferred; v1.1 may be closed out later via `/gsd:audit-milestone` or `/gsd:complete-milestone`

## Session Continuity

Last session: 2026-04-21T20:33:35.510Z
Stopped at: Completed 17-01-PLAN.md
Resume file: None
