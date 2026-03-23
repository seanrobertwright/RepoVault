# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-22)

**Core value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves
**Current focus:** Phase 7 - Infrastructure Fixes

## Current Position

Phase: 7 of 9 (Infrastructure Fixes)
Plan: 2 of 2 in current phase
Status: Phase 7 complete
Last activity: 2026-03-23 -- Completed 07-02 default branch propagation

Progress: [██████████] 100% (phase 7)

## Performance Metrics

**Velocity:**
- Total plans completed: 2 (v1.1)
- Average duration: 3.5min
- Total execution time: 0.12 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 07-infrastructure-fixes | 2 | 7min | 3.5min |

**Recent Trend:**
- Last 5 plans: 07-01 (4min), 07-02 (3min)
- Trend: -

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [v1.1 Roadmap]: Client-side Shiki in useFileContent hook (not server-side route) for Phase 8; promote to server-side if cold-start latency is observed
- [v1.1 Roadmap]: FileContentPanel is read-only Shiki only; Monaco stays strictly in /(viewer) route group
- [v1.1 Roadmap]: Share card tokens across pages, not card components (cards have different contexts)
- [07-01]: globalForShiki pattern matching prisma.ts for HMR-safe singleton consistency
- [07-01]: Exported SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS constants for all callers
- [07-02]: Warning banner is informational only (no retry button) per user decision
- [07-02]: Error classification pattern: rate limit, repo not found, network error, generic fallback

### Pending Todos

None yet.

### Blockers/Concerns

- [Research]: InlineGitHubViewer is a separate 6-tab implementation from GitHubViewerPane (7 tabs) -- both must be updated in sync for Phase 8
- [Research]: Five call sites for FileTreeBrowser must all receive new props -- run `tsc --noEmit` after every prop change

## Session Continuity

Last session: 2026-03-23
Stopped at: Completed 07-01-PLAN.md (phase 7 fully complete)
Resume file: None
