# RepoVault — GitHub Repository Dashboard

## What This Is

A personal dashboard application for managing and organizing GitHub repositories you care about — stars, forks, and manually added repos — all in one place. Built with Next.js and styled with a cyberpunk/synthwave dark neon aesthetic. Includes repo comparison tools, trending discovery, AI-powered scout recommendations, project-based knowledgebases, and an embedded GitHub browsing experience with AI-assisted code review, PR summaries, and CI failure analysis. Replaces the chaotic combination of GitHub stars, browser bookmarks, and mental notes with an organized, searchable, visually striking hub.

## Core Value

Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves — no more losing track of repos in a sea of GitHub stars.

## Current Milestone: v1.0 Polishing — COMPLETE

**Status:** All 6 phases complete (22/22 plans executed). Completed 2026-03-17.

**Delivered features:**
- Dashboard filters (starred, forked, language) with URL persistence
- Trending repo fork/star action buttons with optimistic updates
- Comparison feature freshness timestamp
- Web terminal removed (dead code cleanup)
- Embedded GitHub views (code browsing, issues/PRs, commits, repo management) with ETag caching
- GitHubViewerPane wired to All Repos, Collections, and Trending pages
- Enhanced trending discovery with time windows, language filters, personalized sections, feedback
- AI Scout with full user context, collection badges, and inline actions
- Project-based knowledgebase system with curated repos, status tracking, notes, tech stack summaries, split view, DnD reordering, and export

## Post-v1.0: AI Provider Integration

**Status:** In progress (done outside planning system, 2026-03-21).

**Delivered:**
- 6 AI provider backends: Claude CLI, Codex CLI, Gemini CLI, GitHub Copilot (gh CLI), Anthropic (API key), OpenAI-compatible (API key)
- 5 AI features: PR Summary, AI Code Review, Issue Triage, CI Failure Analysis, Semantic Search
- AI settings page with CLI status checking, login buttons, model selection, feature toggles
- Persistent AI status indicator in header bar
- Usage tracking with cost estimation
- Embeddings-based semantic search

**Not yet implemented (feature toggles exist but no UI/logic):**
- AI Commit Messages
- Enhanced Scout (AI-driven)
- Activity Patterns
- Dependency Analysis

## Requirements

### Validated

- ✓ GitHub OAuth authentication
- ✓ Import existing GitHub stars and forks
- ✓ Overview cards landing page with repo stats and last activity
- ✓ Collections organized by language/tech and purpose with custom tags
- ✓ Freeform tagging system for repos
- ✓ New release tracking as primary activity signal
- ✓ Personal notes on repos
- ✓ Search and filter across all tracked repos
- ✓ Cyberpunk/synthwave dark neon UI theme
- ✓ Repo comparison with side-by-side metrics, charts, and timeline
- ✓ Trending repo discovery with time windows, language filters, and personalized sections
- ✓ AI Scout chat recommendations with collection awareness
- ✓ Dashboard filter: starred repos toggle
- ✓ Dashboard filter: forked repos toggle
- ✓ Dashboard filter: language dropdown
- ✓ Dashboard filter URL persistence (bookmarkable views)
- ✓ Trending repos: star/fork buttons with optimistic updates
- ✓ Trending repos: add to comparison flow
- ✓ Comparison feature: data freshness timestamp
- ✓ Web terminal removed
- ✓ Embedded GitHub: browse repo code and files
- ✓ Embedded GitHub: view and interact with issues and PRs
- ✓ Embedded GitHub: view commit history
- ✓ Embedded GitHub: repo management (branches, settings deep-links)
- ✓ Embedded GitHub: github.dev shortcut
- ✓ Embedded GitHub: ETag caching for API efficiency
- ✓ Project-based knowledgebases with status tracking, notes, export
- ✓ AI provider integration (multi-provider, CLI + API key)
- ✓ AI-powered PR summaries, code review, issue triage, CI failure analysis
- ✓ Semantic search with embeddings

### Out of Scope

- Multi-user/team features — personal tool, local only
- Mobile app — web-first, desktop browser target
- Real-time notifications/push — polling or on-demand refresh is fine
- Deployment infrastructure — local development server only

## Context

- User currently manages 50-200 repos across GitHub stars and forks
- Primary frustrations: stars are unorganized, bookmarks pile up, lose track of updates
- Wants overview cards as the default landing view — quick snapshot of everything
- Collections should support both hierarchical grouping (by language, by purpose) and flat tagging
- New releases are the most actionable activity signal — other activity types deferred
- Import should pull both starred repos and forked repos from their GitHub account
- Dark + neon cyberpunk/synthwave aesthetic: neon pinks, purples, and cyans on deep dark backgrounds
- Embedded GitHub uses hybrid approach: custom cyberpunk-themed UI using GitHub API for common workflows, linking out to github.com for complex operations
- AI providers prefer CLI-based auth (Copilot via gh, Gemini CLI, Codex CLI) over API keys where possible — no key management needed

## Constraints

- **Tech stack**: Next.js (App Router), TypeScript, Tailwind CSS
- **Auth**: GitHub OAuth via NextAuth.js — provides API access for imports and GitHub API calls
- **Database**: SQLite with Prisma ORM — local-only, no external DB services
- **Deployment**: Local only — `npm run dev` or `npm run build && npm start`
- **Design**: Cyberpunk/synthwave dark neon theme — must feel visually distinct
- **GitHub API**: Rate limits apply — cache aggressively, use conditional requests where possible
- **AI**: CLI providers preferred (no API key management); Claude Code OAuth tokens cannot be reused (Anthropic ToS)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Next.js App Router | User preference, modern React patterns, API routes built-in | ✓ Good |
| SQLite + Prisma | Local-only means no need for external DB; Prisma gives type-safe ORM | ✓ Good |
| GitHub OAuth via NextAuth.js | Simplest auth that also provides GitHub API token for imports | ✓ Good |
| Cyberpunk/synthwave neon theme | User's preferred aesthetic — dark backgrounds with neon accents | ✓ Good |
| Remove web terminal | Docker-only feature, dead weight for local development | ✓ Done |
| Hybrid embedded GitHub | Custom UI for common tasks, link out for complex ones — balances scope and utility | ✓ Done |
| Improve comparison (not rebuild) | Feature is already rich; needs UX polish and data freshness, not architecture changes | ✓ Done |
| CLI-first AI providers | Avoid API key management overhead; leverage existing CLI auth (gh, gemini, codex) | ✓ Done |
| GitHub Copilot over GitHub Models | Use gh CLI auth token against GitHub Models API — no separate API key needed | ✓ Done |
| Claude Code as subprocess only | Anthropic ToS prohibits reusing Claude Code OAuth tokens; use claude -p pipe mode | ✓ Done |

---
*Last updated: 2026-03-21 after AI provider integration*
