# RepoVault — GitHub Repository Dashboard

## What This Is

A personal dashboard application for managing and organizing GitHub repositories you care about — stars, forks, and manually added repos — all in one place. Built with Next.js and styled with a cyberpunk/synthwave dark neon aesthetic. Includes repo comparison tools, trending discovery, AI-powered scout recommendations, project-based knowledgebases, and an embedded GitHub browsing experience with AI-assisted code review, PR summaries, and CI failure analysis. Replaces the chaotic combination of GitHub stars, browser bookmarks, and mental notes with an organized, searchable, visually striking hub.

## Core Value

Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves — no more losing track of repos in a sea of GitHub stars.

## Current Milestone: v1.3 GitGowen — Harden & Remote

**Goal:** Make RepoVault safe to run beyond localhost as a single-user app, fix the v1.2 sync/classifier foundation bugs, realign AI providers for remote/BYO-key use, and finish GitGowen v0.1 (the layout engine + Pixi graph UI) on the hardened base. See `.planning/milestones/v1.3-REQUIREMENTS.md` and `v1.3-ROADMAP.md`. Phases 20–22 harden; 23–24 complete GitGowen (the former v1.2 phases 18–19).

## Feature Milestone: v1.2 GitGowen (foundation shipped; UI folded into v1.3)

**Goal:** Ship "GitGowen" — a gorgeous commit graph feature inside RepoVault, inspired by GitKraken. Read-only, GitHub API-driven, web-based. v0.1 lands the per-repo graph foundation; future minor milestones add filters (v0.2), global multi-repo graph (v0.3), and polish (v0.4). **Status:** Phases 16–17 (data + classifier) shipped; Phases 18–19 (layout + UI) not started, re-sequenced into v1.3 as 23–24 so hardening lands first.

**Target features:**
- Per-repo commit graph tab at `/repo/[owner]/[name]/graph`
- Pixi.js canvas renderer with pan/zoom and smooth handling of 2k+ commits
- Background GitHub GraphQL sync worker, stale-while-revalidate caching into Prisma
- AI commit classifier (conventional-commit types + domain tags) via existing Python AI Scout agent
- Opt-in per-commit AI explanations setting (`enableAiExplanations`, default OFF)

**Parallel state:** v1.1 UI Consistency **closed 2026-07-07** — Phase 15 marked complete (build + typecheck + tests green; Phases 16–17 built successfully on its work). The 10th plan (15-10) was a verification gate satisfied by automated checks.

## Previous Milestone: v1.1 UI Consistency (paused)

**Goal:** Unify the repo viewing experience across all pages, add an in-app syntax-highlighted file viewer, fix pre-existing build errors, and standardize card styling.

**What actually shipped (phases 7–15):** Slide-in panel consistency, in-app Shiki file viewer, unified card styling, TheGridCN UI refactor + theming (6 themes), sorting + auto GitHub sync, configurable glow intensity, robust documentation, login screen refactor, missing GitHub viewer tabs (Projects v2, Security, Insights, Actions, Wiki, Dependabot, SBOM), user vault/profile panels, AI Scout refinements, cross-repo security dashboard.

## Current State

**Shipped:** v1.0 Polishing (2026-03-22) — 6 phases, 22 plans, 49 UAT tests passed
**Codebase:** ~70,400 LOC TypeScript/TSX, Next.js App Router, SQLite + Prisma

### v1.0 Delivered
- Dashboard with filterable repo cards, URL-persistent filters, stats bar toggles
- Trending discovery with AI-personalized recommendations, feedback, dismiss, time/language filters
- Embedded GitHub viewer (7 tabs: README, Code, Issues, PRs, Commits, Management, About)
- AI Scout chat with collection badges, star/compare actions
- Project knowledgebases with status tracking, notes, split view, DnD, export
- Comparison tools with data freshness, add-from-trending flow

### Post-v1.0 (outside planning system)
- AI Provider Integration: 6 backends, 5 features, settings page, usage tracking
- GitHub Frontend Proxy: PR workflow, notifications, code editing (Phases 1-3b)
- Phase 4 design spec ready (User/Social and Security features)

### v1.3 GitGowen — Harden & Remote (in progress)
- **Phase 23 complete (2026-07-09):** GitGowen Layout Engine — pure, deterministic lane-assignment engine (`layout(input, frozen?)`) with append-only stability across resyncs: frozen positions byte-stable, frozen-aware lane packing (no collisions with frozen branches, first-parent trunk continuation), D-01 lane reclaim for unreachable commits, and CommitLayout persistence via lock-and-append (LAYOUT-01…09 verified 9/9; 5 plans incl. one gap-closure cycle).
- **Phase 22 complete (2026-07-08):** AI Provider Realignment — OpenRouter + Local AI now first-class providers, codex-cli made ToS-honest (real `OPENAI_API_KEY` only; OAuth replay removed), `claude-agent-sdk` removed from the shipped repo, "GitHub Copilot" → "GitHub Models" relabel (id preserved), all providers driven by a single registry, and a `DEPLOYMENT_MODE` gate that blocks CLI providers when internet-reachable (enforced end-to-end) with an endpoint-URL SSRF guard.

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
- ✓ OpenRouter and Local AI as first-class AI providers (v1.3 Phase 22 — PROV-01, PROV-02)
- ✓ codex-cli honest real-key-only auth; `claude-agent-sdk` removed from shipped repo (v1.3 Phase 22 — PROV-03, PROV-04)
- ✓ "GitHub Copilot" relabeled "GitHub Models"; registry-driven providers + deployment-mode gate blocking CLI providers when remote (v1.3 Phase 22 — PROV-05, D-04)

### Out of Scope

- Multi-user/team features — **single-user** tool (one GitHub identity), but now internet-reachable (see v1.3 scope change below)
- Mobile app — web-first, desktop browser target
- Real-time notifications/push — polling or on-demand refresh is fine

> **Scope change (2026-07-03, v1.3):** RepoVault is moving from local-only to **single-user but internet-reachable** (Docker, tailnet, possibly VPS). It stays single-user — no multi-tenant isolation. This supersedes the "Deployment: Local only" constraint below. Security posture is hardened in milestone v1.3 (Harden & Remote). See `.planning/milestones/v1.3-REQUIREMENTS.md`.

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
- **Database**: SQLite with Prisma ORM — single-file, no external DB services
- **Deployment**: Single-user, self-hosted — local `npm run dev`, or Docker behind a reverse proxy on a tailnet/VPS (v1.3). Requires `AUTH_ALLOWED_GITHUB_LOGINS` set before any remote exposure.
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
| Single-user but internet-reachable (v1.3) | User wants access from anywhere (tailnet/VPS); stays single-user to avoid multi-tenant complexity | ⏳ v1.3 |
| API-key/OpenRouter/local for remote; CLI providers for local | CLI-session providers can't work per-user on a VPS; keep both modes | ⏳ v1.3 |
| Codex subscription OAuth not used | ChatGPT sub ≠ OpenAI API (separate billing); token replay to api.openai.com is ToS-grey and likely 401s | ⏳ v1.3 |

---
*Last updated: 2026-07-09 — Phase 23 (GitGowen Layout Engine) complete: deterministic frozen-stable lane layout + CommitLayout persistence verified (LAYOUT-01…09); v1.3 Harden & Remote milestone in progress; v1.1 closed*
