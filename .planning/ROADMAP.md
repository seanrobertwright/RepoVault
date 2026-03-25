# Roadmap: RepoVault

## Milestones

- v1.0 Polishing -- Phases 1-6 (shipped 2026-03-22)
- v1.1 UI Consistency -- Phases 7-9 (in progress)

## Phases

<details>
<summary>v1.0 Polishing (Phases 1-6) -- SHIPPED 2026-03-22</summary>

- [x] Phase 1: Cleanup and Quick Wins (3/3 plans) -- completed 2026-03-16
- [x] Phase 2: Trending Inline Actions (3/3 plans) -- completed 2026-03-16
- [x] Phase 3: Embedded GitHub Views (3/3 plans) -- completed 2026-03-16
- [x] Phase 4: Polish and Viewer Completion (3/3 plans) -- completed 2026-03-16
- [x] Phase 5: Update Trending Repos and AI Scout (4/4 plans) -- completed 2026-03-16
- [x] Phase 6: Repo Shopping Cart (6/6 plans) -- completed 2026-03-17

Full details: `.planning/milestones/v1.0-ROADMAP.md`

</details>

### v1.1 UI Consistency (In Progress)

**Milestone Goal:** Unify the repo viewing experience across all pages, add an in-app syntax-highlighted file viewer, fix pre-existing build errors, and standardize card styling.

- [x] **Phase 7: Infrastructure Fixes** - Resolve build errors, harden Shiki singleton, propagate defaultBranch, apply synthwave-84 theme
- [x] **Phase 8: In-Pane File Viewer** - Replace window.open() with in-pane syntax-highlighted file content display
- [x] **Phase 9: Viewer Consistency and Card Styling** - Ensure slide-in pane everywhere, remove dead code, unify card tokens

## Phase Details

### Phase 7: Infrastructure Fixes
**Goal**: Build errors are resolved, Shiki singleton survives hot reloads, and default branch is correctly propagated to the file tree
**Depends on**: Phase 6 (v1.0 complete)
**Requirements**: INFRA-01, INFRA-02, INFRA-03, INFRA-04
**Success Criteria** (what must be TRUE):
  1. `npm run build` completes with zero type errors (StatsBarProps mismatch and prisma/adapter-libsql resolved)
  2. Shiki highlighter uses `globalThis` pattern and does not accumulate instances across hot reloads in dev mode
  3. FileTreeBrowser receives `defaultBranch` from its parent pane -- repos with `master` or `develop` as default branch render correctly in the code tab
  4. Synthwave-84 theme with cyberpunk background color replacement is configured in `shiki.ts`
**Plans**: 2 plans

Plans:
- [x] 07-01-PLAN.md — Shiki globalThis singleton + synthwave-84 theme + build verification
- [x] 07-02-PLAN.md — defaultBranch propagation to FileTreeBrowser

### Phase 8: In-Pane File Viewer
**Goal**: Clicking a file in the code browser displays syntax-highlighted content inside the pane instead of opening GitHub
**Depends on**: Phase 7 (Shiki singleton, defaultBranch, theme ready)
**Requirements**: FILE-01, FILE-02, FILE-03, FILE-04, FILE-05, VIEW-11
**Success Criteria** (what must be TRUE):
  1. Clicking a file in FileTreeBrowser on any page renders syntax-highlighted content with line numbers inside the pane -- no browser navigation occurs
  2. File viewer uses synthwave-84 theme with cyberpunk background colors matching the app palette
  3. A breadcrumb bar above the file content shows the file path and allows navigating back to the directory tree
  4. Binary files show a type indicator and download link; image files render an inline preview
  5. Files exceeding 2000 lines display a truncation notice with a "View on GitHub" link
**Plans**: 3 plans

Plans:
- [x] 08-01-PLAN.md — Enhanced useFileContent hook with Shiki highlighting + shared file utilities
- [x] 08-02-PLAN.md — FileContentPanel component (code view, image preview, binary, breadcrumbs, loading/error)
- [x] 08-03-PLAN.md — Wire FileContentPanel into GitHubViewerPane and InlineGitHubViewer

### Phase 9: Viewer Consistency and Card Styling
**Goal**: Every repo card on every page opens the slide-in viewer pane, dead viewer code is removed, and card styling uses shared visual tokens
**Depends on**: Phase 8 (file viewer functional)
**Requirements**: VIEW-10, VIEW-12, CARD-01
**Success Criteria** (what must be TRUE):
  1. Clicking any repo card on dashboard, trending, projects, scout, and all-repos pages opens the slide-in GitHubViewerPane -- no full-page viewer routes used for card clicks
  2. RepoViewerPane component is deleted from the codebase with zero remaining imports
  3. Repo cards across dashboard, trending, projects, and scout share consistent color tokens, spacing, and border styling
**Plans**: 2 plans

Plans:
- [x] 09-01-PLAN.md — Unified RepoCard with neon-cyan styling + wire all pages to GitHubViewerPane
- [x] 09-02-PLAN.md — Dead code removal and visual verification

## Progress

**Execution Order:** 7 -> 8 -> 9 -> 10 -> 11 -> 12 -> 13 -> 14 -> 15

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Cleanup and Quick Wins | v1.0 | 3/3 | Complete | 2026-03-16 |
| 2. Trending Inline Actions | v1.0 | 3/3 | Complete | 2026-03-16 |
| 3. Embedded GitHub Views | v1.0 | 3/3 | Complete | 2026-03-16 |
| 4. Polish and Viewer Completion | v1.0 | 3/3 | Complete | 2026-03-16 |
| 5. Update Trending Repos and AI Scout | v1.0 | 4/4 | Complete | 2026-03-16 |
| 6. Repo Shopping Cart | v1.0 | 6/6 | Complete | 2026-03-17 |
| 7. Infrastructure Fixes | v1.1 | 2/2 | Complete | 2026-03-22 |
| 8. In-Pane File Viewer | v1.1 | 3/3 | Complete | 2026-03-22 |
| 9. Viewer Consistency and Card Styling | v1.1 | 2/2 | Complete | 2026-03-23 |
| 10. TheGridCN UI Refactor and Theming | v1.1 | 6/6 | Complete | 2026-03-24 |
| 11. Sorting and Auto GitHub Sync | v1.2 | 4/4 | Complete | 2026-03-24 |
| 12. Configurable Glow Intensity | v1.2 | 2/2 | Complete | 2026-03-24 |
| 13. Robust Documentation | v1.2 | 3/3 | Complete | 2026-03-25 |
| 14. Login Screen Refactor | v1.2 | 3/3 | Complete | 2026-03-25 |
| 15. GitHub Viewer Tabs, User Vault, AI & Security | v1.3 | 0/10 | Planned | - |

### Phase 10: TheGridCN UI Refactor and Theming

**Goal:** Full-app reskin with TheGridCN components, multi-color theme switching, sidebar upgrade, Sheet-based viewer pane, dialog replacements, theme-aware card glow, My Repos filter, and systematic color token migration
**Depends on:** Phase 9
**Plans:** 6 plans

Plans:
- [x] 10-01-PLAN.md — Bootstrap shadcn/ui + TheGridCN + ThemeProvider + theme switcher
- [x] 10-02-PLAN.md — Sidebar upgrade to TheGridCN Sidebar component
- [x] 10-03-PLAN.md — Viewer pane Sheet + Dialog/AlertDialog replacements
- [x] 10-04-PLAN.md — Hardcoded color token migration across all components
- [x] 10-05-PLAN.md — Theme-aware card glow + My Repos filter chip
- [x] 10-06-PLAN.md — Settings theme switcher + remaining migration + visual verification

### Phase 11: Sorting and Auto GitHub Sync

**Goal:** Add sorting controls for Dashboard / All Repos / Trending / Projects (A-Z, Z-A, Stars, Forks, Activity) and auto GitHub sync on dashboard load (re-sync if data older than user-configurable threshold, default 1 day; track and display last-synced date/time below re-sync button)
**Depends on:** Phase 10
**Plans:** 4 plans

Plans:
- [x] 11-01-PLAN.md — SortDropdown component + sort utility + Zustand persistence + wire Dashboard and All Repos
- [x] 11-02-PLAN.md — Wire sort dropdown into Trending, Projects, and Scout pages
- [x] 11-03-PLAN.md — UserSettings Prisma model + sync API + Settings page sync interval + global ToastProvider
- [x] 11-04-PLAN.md — Auto-sync on dashboard load + shared sync state + last-synced display + re-sync button

### Phase 12: Configurable Glow Intensity

**Goal:** Add configurable glow intensity (Off / Light / Medium / Heavy) to all bordered/elevated UI elements via CSS variable overrides, controlled by a sidebar footer button row, with localStorage + DB persistence and flash-free page loads
**Depends on:** Phase 11
**Plans:** 2 plans

Plans:
- [x] 12-01-PLAN.md — CSS glow variable system + GlowProvider + blocking script + schema + API
- [x] 12-02-PLAN.md — GlowSelector UI component + sidebar integration + visual verification

### Phase 13: Robust Documentation

**Goal:** Comprehensive README.md with friendly per-feature walkthroughs plus an in-app help modal with sidebar TOC navigation, theme-aware rendering, and image lightbox -- all with real screenshots
**Depends on:** Phase 12
**Plans:** 3 plans

Plans:
- [x] 13-01-PLAN.md — Comprehensive README.md with all sections and per-feature usage walkthroughs
- [x] 13-02-PLAN.md — Help content data + help modal with TOC sidebar + app-shell integration
- [x] 13-03-PLAN.md — Real screenshot capture and visual documentation verification

### Phase 14: Login Screen Refactor

**Goal:** Restyle the login page with TheGridCN design system: split-panel layout, atmospheric effects (grid, particles, glow orbs), hero-sized RepoVault logo, cinematic entrance animations, mini theme picker, mobile responsiveness, and complete migration from destructive to primary color tokens
**Depends on:** Phase 13
**Plans:** 3 plans

Plans:
- [x] 14-01-PLAN.md — Atmospheric effect components (grid overlay, particle field, glow orbs)
- [x] 14-02-PLAN.md — Login card, theme picker, and login button color migration
- [x] 14-03-PLAN.md — Split-panel layout, hero panel, entrance animations, page wiring

### Phase 15: Missing GitHub Viewer Tabs, User Vault, AI Improvements, and Issue/PR Slideout

**Goal:** Expand the GitHub viewer from 7 to 13 tabs (adding Wiki, Actions, Projects, Security, Insights, Agents), convert Issue/PR/Commit tabs from link-outs to inline detail views with full interaction, create a User Vault for following GitHub users within the Dashboard, improve Trending personalization and AI Scout conversational refinement, and add a cross-repo Security dashboard
**Depends on:** Phase 14
**Plans:** 10 plans

Plans:
- [ ] 15-01-PLAN.md — Scrollable tab bar + Issue detail inline view with full interaction
- [ ] 15-02-PLAN.md — PR detail inline view with timeline, diff, reviews, and merge
- [ ] 15-03-PLAN.md — Commit detail inline view with syntax-highlighted file-by-file diffs
- [ ] 15-04-PLAN.md — Wiki tab (full page render) + Actions tab (workflow runs with re-run/cancel)
- [ ] 15-05-PLAN.md — Projects v2 tab (GraphQL) + Security tab (Dependabot, code scanning, dependencies)
- [ ] 15-06-PLAN.md — Insights tab (contributor stats, charts) + Agents tab (Copilot info)
- [ ] 15-07-PLAN.md — User Vault: DB model, API, search, profile panels, Dashboard integration
- [ ] 15-08-PLAN.md — Enhanced Trending personalization + AI Scout conversational refinement
- [ ] 15-09-PLAN.md — Cross-repo Security dashboard with sidebar navigation
- [ ] 15-10-PLAN.md — Build verification + full visual/functional verification checkpoint
