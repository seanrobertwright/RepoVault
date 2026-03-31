# Roadmap: RepoVault v1.0 Polishing

## Overview

This milestone closed the UX gaps in an already-functional RepoVault: dashboard filters, trending inline actions, embedded GitHub viewer expansion, URL filter persistence, enhanced trending discovery with AI Scout, and a project-based knowledgebase system. Six phases delivered in dependency order.

**Status: COMPLETE** — All 6 phases, 22 plans executed and verified. Completed 2026-03-17.

## Phases

- [x] **Phase 1: Cleanup and Quick Wins** - Remove dead terminal code, wire up dashboard filters, add comparison freshness timestamp (completed 2026-03-16)
- [x] **Phase 2: Trending Inline Actions** - Add inline star/fork buttons to trending cards with optimistic update and error revert (completed 2026-03-16)
- [x] **Phase 3: Embedded GitHub Views** - Extend viewer with Issues, PRs, Commits tabs and server-side API caching (completed 2026-03-16)
- [x] **Phase 4: Polish and Viewer Completion** - Add filter URL persistence, Management tab, github.dev link, and viewer wiring to all pages (completed 2026-03-16)
- [x] **Phase 5: Update Trending Repos and AI Scout** - Enhanced trending discovery with time windows, language filters, personalized sections, feedback, and improved scout chat (completed 2026-03-16)
- [x] **Phase 6: Repo Shopping Cart** - Project-based knowledgebase system with curated repos, status tracking, notes, tech stack summaries, and split view (completed 2026-03-17)

## Phase Details

### Phase 1: Cleanup and Quick Wins
**Goal**: The nav is clean, dashboard filters work, and the comparison table shows data freshness
**Depends on**: Nothing (first phase)
**Requirements**: CLEAN-01, FILT-01, FILT-02, FILT-03, COMP-01
**Status: COMPLETE**
**Success Criteria** (all verified):
  1. ✅ The web terminal no longer appears in navigation and the route redirects to /
  2. ✅ User can click the starred count in the stats bar to filter the repo list
  3. ✅ User can click the forked count in the stats bar to filter the repo list
  4. ✅ User can pick a language from a dropdown to narrow the repo list
  5. ✅ The comparison table displays a "Data as of: [date]" label

Plans:
- [x] 01-01-PLAN.md — Terminal cleanup and comparison freshness timestamp
- [x] 01-02-PLAN.md — Dashboard stats bar filter controls (starred, forked, language)
- [x] 01-03-PLAN.md — Filter OR/AND combination semantics fix

### Phase 2: Trending Inline Actions
**Goal**: Users can star and fork trending repos without leaving RepoVault, and add them to comparison
**Depends on**: Phase 1
**Requirements**: TREND-01, TREND-02, TREND-03
**Status: COMPLETE** (completed 2026-03-16)
**Success Criteria** (all verified):
  1. ✅ Star button with optimistic update and error revert
  2. ✅ Fork button with confirmation dialog
  3. ✅ Add to comparison flow from trending cards

Plans:
- [x] 02-01-PLAN.md — API routes (star, fork, status) and shared UI components (Toast, ConfirmDialog)
- [x] 02-02-PLAN.md — TrendingActionButtons component and trending card integration
- [x] 02-03-PLAN.md — Comparison page add-from-trending flow

### Phase 3: Embedded GitHub Views
**Goal**: Users can browse issues, PRs, and commits for any repo from inside RepoVault without exhausting API rate limits
**Depends on**: Phase 2
**Requirements**: VIEW-01, VIEW-02, VIEW-03, VIEW-06, VIEW-07
**Status: COMPLETE** (completed 2026-03-16)
**Success Criteria** (all verified):
  1. ✅ Issues tab with open/closed state badges
  2. ✅ Pull Requests tab with state badges
  3. ✅ Commits tab with SHA, message, author, and date
  4. ✅ ETag conditional caching on GitHub API responses
  5. ✅ "View on GitHub" fallback for non-owned repos

Plans:
- [x] 03-01-PLAN.md — ETag caching utility and GitHub API routes (issues, pulls, commits)
- [x] 03-02-PLAN.md — IssuesTab, PullRequestsTab, and CommitsTab components
- [x] 03-03-PLAN.md — GitHubViewerPane integration, rate limit banner, and verification

### Phase 4: Polish and Viewer Completion
**Goal**: Filtered dashboard views are bookmarkable and the viewer has branch/settings access and a github.dev shortcut
**Depends on**: Phase 3
**Requirements**: FILT-04, VIEW-04, VIEW-05
**Status: COMPLETE** (completed 2026-03-16)
**Success Criteria** (all verified):
  1. ✅ URL filter persistence — bookmarkable filtered views
  2. ✅ Management tab with branch list and settings deep-links
  3. ✅ "Open in github.dev" button in Code tab
  4. ✅ GitHubViewerPane wired to All Repos, Collections, and Trending pages
  5. ✅ Repo deduplication (starred+forked merged into single cards)

Plans:
- [x] 04-01-PLAN.md — Management tab (branches + settings deep-links) and github.dev shortcut
- [x] 04-02-PLAN.md — Dashboard URL filter persistence and repo deduplication
- [x] 04-03-PLAN.md — GitHubViewerPane wiring to All Repos, Collections, and Trending pages

### Phase 5: Update Trending Repos and AI Scout
**Goal**: Trending discovery is personalized with time windows, language filters, and two-section layout; AI Scout chat provides richer recommendations with collection awareness and inline actions
**Depends on:** Phase 4
**Status: COMPLETE** (completed 2026-03-16)
**Success Criteria** (all verified):
  1. ✅ Time window filters (Today, This Week, This Month)
  2. ✅ Language filtering on trending
  3. ✅ "Recommended for You" and "Trending on GitHub" as separate sections
  4. ✅ Fallback scoring when Python agent unavailable
  5. ✅ Python agent 45-second timeout
  6. ✅ Thumbs up/down feedback that persists
  7. ✅ Dismiss repos from trending (don't reappear)
  8. ✅ Scout sends full user context (repos, tags, feedback)
  9. ✅ "In Your Collection" / "Discover on GitHub" badges
  10. ✅ Star and compare action buttons on Scout suggestion cards

Plans:
- [x] 05-01-PLAN.md — Backend: Prisma schema, GitHub search, fallback scoring, trending API, feedback/dismissed routes
- [x] 05-02-PLAN.md — Scout chat context enrichment and suggestion card badges/actions
- [x] 05-03-PLAN.md — Trending UI: filters, two-section layout, feedback buttons, dismiss
- [x] 05-04-PLAN.md — Scout chat wiring and end-to-end verification

### Phase 6: Repo Shopping Cart
**Goal**: Users can create named projects as curated knowledgebases of repos with per-repo status tracking, markdown notes, auto-derived tech stack summaries, split view browsing, drag-and-drop reordering, and export
**Depends on:** Phase 5
**Status: COMPLETE** (completed 2026-03-17)
**Success Criteria** (all verified):
  1. ✅ Create, edit, pin, archive, and delete projects
  2. ✅ Add repos from dashboard, trending, scout, and project page
  3. ✅ Per-repo status tag and optional markdown notes
  4. ✅ Auto-derived tech stack bar from repo languages/topics
  5. ✅ Resizable split view with inline GitHub viewer
  6. ✅ Drag-and-drop reorder for repos and sidebar projects
  7. ✅ Export as Markdown or JSON
  8. ✅ Archived projects are read-only
  9. ✅ Sidebar shows expandable Projects section
  10. ✅ Multi-project badge on repos in multiple projects

Plans:
- [x] 06-01-PLAN.md — Prisma schema (Project + ProjectRepo models) and all API routes
- [x] 06-02-PLAN.md — Projects list page (card grid, create modal) and sidebar section
- [x] 06-03-PLAN.md — Project detail page (repo cards, notes editor, tech stack bar)
- [x] 06-04-PLAN.md — AddToProject dropdown and integration across all surfaces
- [x] 06-05-PLAN.md — Split view with resizable panels and drag-and-drop reordering
- [x] 06-06-PLAN.md — Polish (README preview, export, archive mode) and verification

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Cleanup and Quick Wins | 3/3 | Complete | 2026-03-16 |
| 2. Trending Inline Actions | 3/3 | Complete | 2026-03-16 |
| 3. Embedded GitHub Views | 3/3 | Complete | 2026-03-16 |
| 4. Polish and Viewer Completion | 3/3 | Complete | 2026-03-16 |
| 5. Update Trending Repos and AI Scout | 4/4 | Complete | 2026-03-16 |
| 6. Repo Shopping Cart | 6/6 | Complete | 2026-03-17 |
| **Total** | **22/22** | **MILESTONE COMPLETE** | **2026-03-17** |

## Post-v1.0 Work (Outside Planning System)

The following was completed ad-hoc after the milestone, not tracked through the phase system:

### AI Provider Integration (2026-03-21)
- 6 provider backends: Claude CLI, Codex CLI, Gemini CLI, GitHub Copilot, Anthropic API, OpenAI-compatible
- 5 AI features: PR Summary, Code Review, Issue Triage, CI Failure Analysis, Semantic Search
- AI settings page with CLI status, login buttons, model selection, feature toggles
- Persistent AI status indicator in header
- Usage tracking with cost estimation
- Embeddings-based semantic search

### Remaining Feature Toggles (not yet implemented)
- AI Commit Messages
- Enhanced Scout (AI-driven)
- Activity Patterns
- Dependency Analysis
