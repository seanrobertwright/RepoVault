# RepoVault — GitHub Repository Dashboard

## What This Is

A personal dashboard application for managing and organizing GitHub repositories you care about — stars, forks, and manually added repos — all in one place. Built with Next.js and styled with a cyberpunk/synthwave dark neon aesthetic. Includes repo comparison tools, trending discovery, AI-powered scout recommendations, and an embedded GitHub browsing experience. Replaces the chaotic combination of GitHub stars, browser bookmarks, and mental notes with an organized, searchable, visually striking hub.

## Core Value

Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves — no more losing track of repos in a sea of GitHub stars.

## Current Milestone: v1.0 Polishing

**Goal:** Polish existing features, add dashboard filters, improve trending & comparison, remove dead code, and add embedded GitHub browsing experience.

**Target features:**
- Dashboard filters (starred, forked, language)
- Trending repo fork/star action buttons
- Comparison feature improvements
- Remove web terminal (dead code)
- Embedded GitHub views (code browsing, issues/PRs, commits, repo management)

## Requirements

### Validated

- ✓ GitHub OAuth authentication — existing
- ✓ Import existing GitHub stars — existing
- ✓ Import forked repositories — existing
- ✓ Overview cards landing page with repo stats and last activity — existing
- ✓ Collections organized by language/tech and purpose with custom tags — existing
- ✓ Freeform tagging system for repos — existing
- ✓ New release tracking as primary activity signal — existing
- ✓ Personal notes on repos — existing
- ✓ Search and filter across all tracked repos — existing
- ✓ Cyberpunk/synthwave dark neon UI theme — existing
- ✓ Repo comparison with side-by-side metrics, charts, and timeline — existing
- ✓ Trending repo discovery — existing
- ✓ AI Scout chat recommendations — existing

### Active

- [ ] Dashboard filter: starred repos (yes/no toggle)
- [ ] Dashboard filter: forked repos (yes/no toggle)
- [ ] Dashboard filter: language (full GitHub language list)
- [ ] Trending repos: fork button with color styling
- [ ] Trending repos: star button with color styling
- [ ] Comparison feature UX improvements (based on audit)
- [ ] Remove web terminal feature and all related code
- [ ] Embedded GitHub: browse repo code and files
- [ ] Embedded GitHub: view and interact with issues and PRs
- [ ] Embedded GitHub: view commit history and diffs
- [ ] Embedded GitHub: repo management (settings, collaborators, branches)
- [ ] Embedded GitHub: hybrid approach — custom UI for common tasks, link out for complex ones

### Out of Scope

- Multi-user/team features — personal tool, local only
- Mobile app — web-first, desktop browser target
- Real-time notifications/push — polling or on-demand refresh is fine
- Deployment infrastructure — local development server only
- Web terminal — removed (was Docker-only, not useful for local dev)

## Context

- User currently manages 50-200 repos across GitHub stars and forks
- Primary frustrations: stars are unorganized, bookmarks pile up, lose track of updates
- Wants overview cards as the default landing view — quick snapshot of everything
- Collections should support both hierarchical grouping (by language, by purpose) and flat tagging
- New releases are the most actionable activity signal — other activity types deferred
- Import should pull both starred repos and forked repos from their GitHub account
- Dark + neon cyberpunk/synthwave aesthetic: neon pinks, purples, and cyans on deep dark backgrounds
- Comparison feature already has: side-by-side metrics table (9 metrics with winner highlighting), bar/radar charts, activity timeline, save/share functionality — needs UX polish, not rebuild
- Web terminal was an iframe to ttyd running in Docker agent container on port 7681 — doesn't work outside Docker
- Embedded GitHub should use hybrid approach: custom cyberpunk-themed UI using GitHub API for common workflows (browse code, issues, PRs, commits), linking out to github.com for complex operations

## Constraints

- **Tech stack**: Next.js (App Router), TypeScript, Tailwind CSS — user's preference
- **Auth**: GitHub OAuth via NextAuth.js — provides API access for imports and GitHub API calls
- **Database**: SQLite with Prisma ORM — local-only, no external DB services
- **Deployment**: Local only — `npm run dev` or `npm run build && npm start`
- **Design**: Cyberpunk/synthwave dark neon theme — must feel visually distinct
- **GitHub API**: Rate limits apply — cache aggressively, use conditional requests where possible

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Next.js App Router | User preference, modern React patterns, API routes built-in | ✓ Good |
| SQLite + Prisma | Local-only means no need for external DB; Prisma gives type-safe ORM | ✓ Good |
| GitHub OAuth via NextAuth.js | Simplest auth that also provides GitHub API token for imports | ✓ Good |
| Cyberpunk/synthwave neon theme | User's preferred aesthetic — dark backgrounds with neon accents | ✓ Good |
| Remove web terminal | Docker-only feature, dead weight for local development | — Pending |
| Hybrid embedded GitHub | Custom UI for common tasks, link out for complex ones — balances scope and utility | — Pending |
| Improve comparison (not rebuild) | Feature is already rich; needs UX polish and data freshness, not architecture changes | — Pending |

---
*Last updated: 2026-03-15 after v1.0 Polishing milestone start*
