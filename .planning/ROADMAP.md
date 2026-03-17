# Roadmap: RepoVault v1.0 Polishing

## Overview

This milestone closes the UX gaps in an already-functional RepoVault: dashboard filters that were never wired up, trending cards that are read-only when they should support inline actions, a dead web terminal cluttering the nav, a comparison table missing data freshness context, and an embedded GitHub viewer missing its Issues, PRs, and Commits tabs. Four phases deliver these in dependency order — cleanup first to establish a clean baseline, then trending actions to validate OAuth scope, then the high-complexity embedded viewer expansion, then the final polish additions.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Cleanup and Quick Wins** - Remove dead terminal code, wire up dashboard filters, add comparison freshness timestamp
- [x] **Phase 2: Trending Inline Actions** - Add inline star/fork buttons to trending cards with optimistic update and error revert (completed 2026-03-16)
- [x] **Phase 3: Embedded GitHub Views** - Extend viewer with Issues, PRs, Commits tabs and server-side API caching (completed 2026-03-16)
- [ ] **Phase 4: Polish and Viewer Completion** - Add filter URL persistence, Management tab, github.dev link, and comparison shortcut from trending
- [x] **Phase 5: Update Trending Repos and AI Scout** - Enhanced trending discovery with time windows, language filters, personalized sections, feedback, and improved scout chat (completed 2026-03-16)

## Phase Details

### Phase 1: Cleanup and Quick Wins
**Goal**: The nav is clean, dashboard filters work, and the comparison table shows data freshness
**Depends on**: Nothing (first phase)
**Requirements**: CLEAN-01, FILT-01, FILT-02, FILT-03, COMP-01
**Success Criteria** (what must be TRUE):
  1. The web terminal no longer appears in navigation and the route returns nothing
  2. User can click the starred count in the stats bar to filter the repo list to starred repos only
  3. User can click the forked count in the stats bar to filter the repo list to forked repos only
  4. User can pick a language from a dropdown to narrow the repo list to that language
  5. The comparison table displays a "Data as of: [date]" label showing when the data was last fetched
**Plans:** 2 plans

Plans:
- [ ] 01-01-PLAN.md — Terminal cleanup and comparison freshness timestamp
- [ ] 01-02-PLAN.md — Dashboard stats bar filter controls (starred, forked, language)

### Phase 2: Trending Inline Actions
**Goal**: Users can star and fork trending repos without leaving RepoVault, and add them to comparison
**Depends on**: Phase 1
**Requirements**: TREND-01, TREND-02, TREND-03
**Success Criteria** (what must be TRUE):
  1. User can click a star button on a trending card and the star count updates immediately with a revert if the API call fails
  2. User can click a fork button on a trending card and is confirmed the fork was created on GitHub
  3. User can click "Add to comparison" on a trending card and is taken to the comparison page with that repo pre-loaded
**Plans:** 3/3 plans complete

Plans:
- [ ] 02-01-PLAN.md -- API routes (star, fork, status) and shared UI components (Toast, ConfirmDialog)
- [ ] 02-02-PLAN.md -- TrendingActionButtons component and trending card integration
- [ ] 02-03-PLAN.md -- Comparison page add-from-trending flow

### Phase 3: Embedded GitHub Views
**Goal**: Users can browse issues, PRs, and commits for any repo from inside RepoVault without exhausting API rate limits
**Depends on**: Phase 2
**Requirements**: VIEW-01, VIEW-02, VIEW-03, VIEW-06, VIEW-07
**Success Criteria** (what must be TRUE):
  1. User can open the Issues tab for a repo they own and see a list of issues with open/closed state badges
  2. User can open the Pull Requests tab and see PRs with state badges; write operations link out to GitHub
  3. User can open the Commits tab and see commit SHA, message, author, and date for recent commits
  4. GitHub API responses are cached with ETag conditional requests so repeated tab opens do not burn rate-limit quota
  5. For a starred external repo the user does not own, the viewer shows a "View on GitHub" fallback instead of a broken empty list
**Plans:** 3/3 plans complete

Plans:
- [ ] 03-01-PLAN.md — ETag caching utility and GitHub API routes (issues, pulls, commits)
- [ ] 03-02-PLAN.md — IssuesTab, PullRequestsTab, and CommitsTab components
- [ ] 03-03-PLAN.md — GitHubViewerPane integration, rate limit banner, and verification

### Phase 4: Polish and Viewer Completion
**Goal**: Filtered dashboard views are bookmarkable and the viewer has branch/settings access and a github.dev shortcut
**Depends on**: Phase 3
**Requirements**: FILT-04, VIEW-04, VIEW-05
**Success Criteria** (what must be TRUE):
  1. User can copy the URL of a filtered dashboard view and share or bookmark it — the filters restore on load
  2. User can open the Management tab to see the branch list with deep-links to GitHub settings and collaborator pages
  3. User can click "Open in github.dev" from the Code tab and land in the browser-based editor for that repo
**Plans:** 3 plans

Plans:
- [x] 04-01-PLAN.md — Management tab (branches + settings deep-links) and github.dev shortcut
- [ ] 04-02-PLAN.md — Dashboard URL filter persistence and repo deduplication
- [ ] 04-03-PLAN.md — GitHubViewerPane wiring to All Repos, Collections, and Trending pages

### Phase 5: Update Trending Repos and AI Scout
**Goal**: Trending discovery is personalized with time windows, language filters, and two-section layout; AI Scout chat provides richer recommendations with collection awareness and inline actions
**Depends on:** Phase 4
**Requirements**: TREND-04, TREND-05, TREND-06, TREND-07, TREND-08, TREND-09, TREND-10, TREND-11, TREND-12, TREND-13, TREND-14, TREND-15, SCOUT-01, SCOUT-02, SCOUT-03, SCOUT-04, SCOUT-05
**Success Criteria** (what must be TRUE):
  1. User can select time windows (Today, This Week, This Month) to change trending results
  2. User can filter trending by language
  3. Trending page shows "Recommended for You" and "Trending on GitHub" as separate sections
  4. Fallback scoring works when Python agent is unavailable (multi-factor: language, topics, stars, recency)
  5. Python agent timeout is 45 seconds, not 10 minutes
  6. User can thumbs up/down recommendations and feedback persists
  7. User can dismiss repos from trending, dismissed repos don't reappear
  8. Scout chat sends full user context (all repos, tags, feedback) to AI
  9. Scout suggestion cards show "In Your Collection" or "Discover on GitHub" badges
  10. Scout suggestion cards have star and compare action buttons
**Plans:** 4/4 plans complete

Plans:
- [ ] 05-01-PLAN.md — Backend: Prisma schema, GitHub search functions, fallback scoring, trending API, feedback/dismissed routes
- [ ] 05-02-PLAN.md — Scout chat context enrichment and suggestion card badges/actions
- [ ] 05-03-PLAN.md — Trending UI: filters, two-section layout, feedback buttons, dismiss
- [ ] 05-04-PLAN.md — Scout chat wiring and end-to-end verification checkpoint

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Cleanup and Quick Wins | 0/2 | Not started | - |
| 2. Trending Inline Actions | 3/3 | Complete   | 2026-03-16 |
| 3. Embedded GitHub Views | 3/3 | Complete   | 2026-03-16 |
| 4. Polish and Viewer Completion | 1/3 | In progress | - |
| 5. Update Trending Repos and AI Scout | 4/4 | Complete   | 2026-03-16 |

### Phase 6: Repo Shopping Cart - allow users to create a shopping-cart type collection of repos that they are, or intend on using in their own projects, as a type of knowledgebase

**Goal:** [To be planned]
**Depends on:** Phase 5
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd:plan-phase 6 to break down)
