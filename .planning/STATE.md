# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-22)

**Core value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves
**Current focus:** Phase 8 - In-Pane File Viewer

## Current Position

Phase: 8 of 9 (In-Pane File Viewer)
Plan: 2 of 3 in current phase
Status: Executing
Last activity: 2026-03-23 -- Completed 08-02-PLAN.md

Progress: [█████░░░░░] 56% (v1.1 milestone)

## Performance Metrics

**Velocity:**
- Total plans completed: 4 (v1.1)
- Average duration: 2.9min
- Total execution time: 0.19 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 07-infrastructure-fixes | 2 | 7min | 3.5min |
| 08-in-pane-file-viewer | 2 | 5min | 2.5min |

**Recent Trend:**
- Last 5 plans: 07-01 (4min), 07-02 (3min), 08-01 (3min), 08-02 (2min)
- Trend: improving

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
- [08-01]: queryKey changed from 'blob' to 'file-content' to avoid cache collisions
- [08-01]: 2000-line truncation before Shiki highlighting for performance
- [08-01]: Shiki fallback chain: language -> plaintext -> escaped HTML
- [08-02]: Reuse CodeView as-is for text rendering (no modifications needed)
- [08-02]: Self-contained fadeIn keyframes via inline style tag (no global CSS changes)

### Pending Todos

None yet.

### Blockers/Concerns

- [Research]: InlineGitHubViewer is a separate 6-tab implementation from GitHubViewerPane (7 tabs) -- both must be updated in sync for Phase 8
- [Research]: Five call sites for FileTreeBrowser must all receive new props -- run `tsc --noEmit` after every prop change

## Session Continuity

Last session: 2026-03-23
Stopped at: Completed 08-02-PLAN.md
Resume file: None
