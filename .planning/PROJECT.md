# RepoVault — GitHub Repository Dashboard

## What This Is

A personal dashboard application for managing and organizing GitHub repositories you care about — stars, forks, and manually added repos — all in one place. Built with Next.js and styled with a cyberpunk/synthwave dark neon aesthetic. Replaces the chaotic combination of GitHub stars, browser bookmarks, and mental notes with an organized, searchable, visually striking hub.

## Core Value

Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves — no more losing track of repos in a sea of GitHub stars.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] GitHub OAuth authentication
- [ ] Import existing GitHub stars
- [ ] Import forked repositories
- [ ] Overview cards landing page with repo stats and last activity
- [ ] Collections organized by language/tech and purpose with custom tags
- [ ] Freeform tagging system for repos
- [ ] New release tracking as primary activity signal
- [ ] Personal notes on repos
- [ ] Search and filter across all tracked repos
- [ ] Cyberpunk/synthwave dark neon UI theme

### Out of Scope

- Multi-user/team features — personal tool, local only
- Mobile app — web-first, desktop browser target
- Real-time notifications/push — polling or on-demand refresh is fine
- Full activity tracking (commits, PRs, issues) — releases only for v1
- Deployment infrastructure — local development server only

## Context

- User currently manages 50-200 repos across GitHub stars and forks
- Primary frustrations: stars are unorganized, bookmarks pile up, lose track of updates
- Wants overview cards as the default landing view — quick snapshot of everything
- Collections should support both hierarchical grouping (by language, by purpose) and flat tagging
- New releases are the most actionable activity signal — other activity types deferred
- Import should pull both starred repos and forked repos from their GitHub account
- Dark + neon cyberpunk/synthwave aesthetic: neon pinks, purples, and cyans on deep dark backgrounds

## Constraints

- **Tech stack**: Next.js (App Router), TypeScript, Tailwind CSS — user's preference
- **Auth**: GitHub OAuth via NextAuth.js — provides API access for imports
- **Database**: SQLite with Prisma ORM — local-only, no external DB services
- **Deployment**: Local only — `npm run dev` or `npm run build && npm start`
- **Design**: Cyberpunk/synthwave dark neon theme — must feel visually distinct

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Next.js App Router | User preference, modern React patterns, API routes built-in | — Pending |
| SQLite + Prisma | Local-only means no need for external DB; Prisma gives type-safe ORM | — Pending |
| GitHub OAuth via NextAuth.js | Simplest auth that also provides GitHub API token for imports | — Pending |
| Release tracking only (not full activity) | Most actionable signal, reduces API call complexity for v1 | — Pending |
| Cyberpunk/synthwave neon theme | User's preferred aesthetic — dark backgrounds with neon accents | — Pending |

---
*Last updated: 2026-02-23 after initialization*
