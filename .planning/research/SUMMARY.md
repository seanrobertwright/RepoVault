# Project Research Summary

**Project:** RepoVault v1.0 Polishing
**Domain:** GitHub repository dashboard — personal vault with embedded browsing, filtering, comparison, and trending actions
**Researched:** 2026-03-15
**Confidence:** HIGH

## Executive Summary

RepoVault is a mature Next.js personal-tool application completing its v1.0 polish milestone. The codebase is fully operational with authentication, a repo dashboard, file/README viewer, comparison tooling, and AI-powered trending recommendations. The v1.0 milestone is additive: it closes UX gaps (stats bar filters not clickable, language picker missing, trending cards read-only), extends the embedded viewer with Issues/PRs/Commits tabs, and removes a dead web terminal. No architectural pivots are needed — all new work follows patterns already established in the codebase.

The recommended approach is to extend what exists rather than introduce new abstractions. A single new library (`shiki` for server-side syntax highlighting) is the only dependency change. All GitHub API work follows the established server-side proxy pattern through Next.js Route Handlers, using the OAuth token from NextAuth sessions — this token must never reach the browser. Filtering remains client-side `useMemo` over the already-loaded repo list. New viewer tabs each get their own component file under `components/github-viewer/` to prevent `GitHubViewerPane` from bloating further.

The two highest-impact risks are (1) GitHub API rate limit exhaustion once three new data-heavy tabs are added to the viewer — caching must be implemented before the new tabs ship, not after — and (2) the embedded Issues/PRs tabs silently returning empty results for starred external repos because GitHub returns 404 (not 403) for private/unscoped resources. Both risks are well-understood and have clear mitigations documented in the research. Overall confidence is HIGH because research was grounded in direct codebase inspection and official GitHub documentation.

---

## Key Findings

### Recommended Stack

The existing stack (Next.js 16, React 19, TypeScript 5, Tailwind 4, Prisma + LibSQL, NextAuth 5, react-markdown) is sound and must not be modified. The only addition is `shiki@^4.0.2` for server-side syntax highlighting in the file content API route — it runs in the Node.js Route Handler, produces self-contained HTML with inline styles, and has zero client bundle impact. All alternatives (react-syntax-highlighter, prismjs, highlight.js) push 800KB+ to the client and are rejected. GitHub REST API version `2022-11-28` is the established version; a newer `2026-03-10` version exists with breaking changes and must not be adopted in this milestone.

**Core technologies:**
- `shiki@^4.0.2`: Server-side code highlighting in `/api/repos/[id]/contents` — only new library needed
- GitHub REST API `2022-11-28`: Issues, PRs, commits, branches, star, fork endpoints — all follow existing auth pattern
- Existing `githubFetch()` in `lib/github.ts`: Extend for new proxy routes — do not add Octokit

**What NOT to add:**
- `@octokit/rest` — redundant with existing typed fetch wrappers
- `react-query` / `swr` — overkill for a single-user local tool
- iFrame embeds — github.com sets `X-Frame-Options: DENY`; technically impossible
- New API versions — `2026-03-10` has breaking changes

### Expected Features

The milestone has a clear priority split: P1 features address table stakes gaps that make the product feel incomplete; P2 features are differentiators to add once the core is solid.

**Must have (table stakes — v1.0):**
- Dashboard filter: starred/forked via stats bar click — infrastructure exists, just needs wiring
- Dashboard filter: language picker dropdown — language data already computed in `DashboardClient`
- Trending inline star button — with optimistic update + revert on error; requires new `/api/github/star` route (not reuse of `/api/repos/[id]/star` which requires a Prisma DB record)
- Trending inline fork button — same pattern as star
- Remove web terminal — delete route directory, remove nav link, run `tsc --noEmit` to confirm clean
- Comparison: data freshness timestamp — use `updatedAt` field already on Repo model
- Embedded viewer: Issues tab — GitHub REST `GET /repos/{owner}/{repo}/issues`, list view, link-out for detail
- Embedded viewer: PRs tab — same pattern as issues
- Embedded viewer: Commits tab — paginated list, null-check author/committer fields

**Should have (competitive — v1.x after validation):**
- Filter persistence in URL query string — `useSearchParams` in Next.js App Router
- Embedded viewer: Management tab — branch list, settings deep-links
- "Add to comparison" button on trending cards — navigate to `/compare` with trending repo name
- Link to `github.dev` from Code tab — one-liner addition, high value

**Defer (v2+):**
- Comparison: search GitHub repos not in vault — requires new code path and scope increase
- Issue/PR label filtering in embedded viewer — link to GitHub with pre-filtered URL as interim
- Inline issue/PR creation — weeks of work to match GitHub's native form

### Architecture Approach

The architecture follows a clean three-layer pattern: Server Components fetch from Prisma and pass serialized data to Client Components; Client Components own interactivity and call Next.js API Route Handlers for live GitHub data; Route Handlers proxy to `api.github.com` using the server-side OAuth token. The four established patterns to follow are: (1) GitHub API Proxy — all GitHub calls stay server-side; (2) Server→Client handoff — page RSC does DB query, client component owns state; (3) Hybrid embedded view — custom UI for reads, link-out to GitHub for writes; (4) Client-side filter state — in-memory `useMemo` over server-loaded repo list.

**Major components:**
1. `FilterBar` (new) — starred/forked toggles + language dropdown; stateless, emits `FilterChip` events to `DashboardClient`
2. `IssuesBrowser` / `PullRequestsBrowser` / `CommitHistory` (new) — self-contained tab components under `components/github-viewer/`; each fetches its own data on mount; `GitHubViewerPane` only manages tab switching
3. `/api/github/star` and `/api/github/fork` (new routes) — accept `{ owner, name }` instead of Prisma `id`; needed because trending repos are not in SQLite
4. `/api/repos/[id]/issues`, `/pulls`, `/commits`, `/branches` (new routes) — thin proxies following existing `readme/route.ts` and `contents/route.ts` pattern
5. `TrendingClient` — extend with inline star/fork buttons wired to the new `/api/github/*` routes

**Key data flow rules:**
- GitHub live content (issues, PRs, commits, code): always fetched live via proxy; never cached in SQLite
- Repo metadata (stars count, language): stored in SQLite at import time; stale by design; viewer pane fetches fresh via `github-info` route on open
- Auth token: GitHub OAuth → NextAuth Account.access_token in SQLite → server-side session → proxy route headers; never in client props

### Critical Pitfalls

1. **GitHub API rate limit exhaustion from uncached viewer tabs** — implement in-process caching with ETag conditional requests on the contents proxy before adding three new data-heavy tabs; without this, a user browsing code + issues + commits across multiple repos can exhaust 5,000 req/hr quickly
2. **Incomplete terminal removal leaving dead references** — deletion is a 5-step checklist: remove nav item from `sidebar.tsx`, remove `Terminal` icon import if unused, delete `src/app/(dashboard)/terminal/` directory, run `tsc --noEmit`, grep for "terminal" and "7681" to confirm zero hits; also add a `next.config.js` redirect from `/terminal` to `/` for bookmarks
3. **Filter state type string mismatch** — the existing `filteredRepos` logic handles `"language"`, `"source"`, and `"tag"` types; starred/forked controls must emit `{ type: "source", label: "star" }` / `{ type: "source", label: "fork" }` — do not introduce a new type string like `"starred"` which would silently do nothing
4. **Issues/PRs tabs silently 404 for starred external repos** — GitHub returns 404 (not 403) for insufficiently-scoped private resources; implement an ownership check (`repo.owner === session.user.githubUsername`) and link-out to GitHub for non-owned repos instead of proxying
5. **Trending star/fork via wrong API route** — `/api/repos/[id]/star` always does `prisma.repo.findUnique` first; trending repos are not in Prisma and will always 404; create separate `/api/github/star` and `/api/github/fork` routes that take `{ owner, name }` in the request body

---

## Implications for Roadmap

Based on research, the build order is driven by two constraints: (a) deletions and quick wins should come first to establish a clean baseline; (b) API infrastructure (Route Handlers) must precede UI components that depend on it. Architecture research explicitly sequenced the features — that ordering is adopted here.

### Phase 1: Cleanup and Quick Wins

**Rationale:** Remove the dead terminal feature and implement the lowest-complexity features first to deliver immediate visible polish and establish the correct filter type strings before any filter UI is written. These tasks have no dependencies on each other or on new API routes.

**Delivers:** Clean nav (no terminal), clickable stats bar filters, language picker dropdown, comparison data freshness label.

**Addresses:** Terminal removal, dashboard starred/forked/language filters, comparison timestamp.

**Avoids:** Filter type string mismatch pitfall — audit `filteredRepos` switch cases before writing any filter control; Incomplete terminal removal pitfall — execute as a 5-step checklist with `tsc --noEmit` verification.

**Research flags:** Standard patterns — no phase-level research needed; filter wiring is low-risk with the pitfall checklist.

### Phase 2: Trending Inline Actions

**Rationale:** Trending star/fork requires new API routes (`/api/github/star`, `/api/github/fork`) that deviate from the existing pattern (no Prisma lookup). Isolating this in its own phase prevents confusion between the two star/fork patterns. It also unblocks validating OAuth scope coverage before the heavier embedded viewer work begins.

**Delivers:** Inline star/fork buttons on trending cards with optimistic update + revert on error.

**Uses:** New `/api/github/star` and `/api/github/fork` Route Handlers accepting `{ owner, name }` in request body.

**Avoids:** Reuse-wrong-route pitfall — the existing `/api/repos/[id]/star` requires a Prisma record; trending repos are not in Prisma; OAuth scope verification for `public_repo` coverage before shipping.

**Research flags:** Standard patterns — straightforward API proxying. Manually verify star count changes on GitHub before marking done.

### Phase 3: Embedded GitHub Views (Issues, PRs, Commits)

**Rationale:** This is the highest-complexity work: three new API routes, three new viewer components, tab bar extension, and caching requirements. It must come after cleanup (Phase 1) establishes a stable baseline and after OAuth scope is validated (Phase 2). Caching must be implemented before or concurrently with new tabs — not retrofitted after.

**Delivers:** Issues tab, PRs tab, Commits tab in `GitHubViewerPane`; server-side response caching on contents and new routes.

**Implements:** `IssuesBrowser`, `PullRequestsBrowser`, `CommitHistory` components under `components/github-viewer/`; `/api/repos/[id]/issues`, `/pulls`, `/commits`, `/branches` Route Handlers; `shiki` integration in `/api/repos/[id]/contents` for syntax-highlighted file viewing.

**Avoids:** Rate limit exhaustion — add ETag caching before releasing tabs; 404 on external repos — implement ownership check and link-out fallback for non-owned repos; monolithic pane — each tab is its own component file, `GitHubViewerPane` only manages tab switching.

**Research flags:** This phase needs the most careful implementation. Two pitfalls (rate limits, 404 on external repos) require design decisions before coding begins. No additional research-phase needed — the patterns are well-documented — but implementation should start with the API routes and validate each endpoint against both owned and starred-external repos before building UI.

### Phase 4: Polish and v1.x Additions

**Rationale:** After core features are stable and tested, add the differentiator features that improve the experience but are not blocking for v1.0: filter URL persistence, Management tab in viewer, `github.dev` link from Code tab, and "Add to comparison" from trending cards.

**Delivers:** Bookmarkable filtered views, branch/settings quick access in viewer, github.dev shortcut, comparison workflow from trending.

**Addresses:** v1.x feature list from FEATURES.md.

**Research flags:** All are standard patterns. Filter URL persistence uses `useSearchParams` from Next.js App Router (documented). No phase research needed.

### Phase Ordering Rationale

- Phase 1 before all others: clean slate and no broken filter state when building controls
- Phase 2 before Phase 3: OAuth scope validation and the trending API routes establish the "no-Prisma" GitHub action pattern before the more complex viewer work
- Phase 3 is self-contained: all viewer tabs share the same infrastructure (Route Handler pattern, tab bar extension, caching) and are built together
- Phase 4 is additive: safe to add incrementally after v1.0 is stable; none of these create regression risk

### Research Flags

Phases needing careful implementation attention (not additional research-phase, but specific checklist items):

- **Phase 1:** Run `tsc --noEmit` after terminal deletion; verify filter chips use exact type strings `"source"` and `"language"` matching existing switch cases
- **Phase 2:** Manually verify star count changes on GitHub after implementation; confirm `public_repo` OAuth scope is covered before shipping
- **Phase 3:** Test Issues/PRs tab against an owned repo AND a starred-but-not-owned external repo; implement caching before releasing tabs; null-check `commit.author` and `commit.committer` in `CommitHistory`

Phases with standard patterns (no research-phase needed):

- **Phase 1:** Cleanup and filter wiring — all patterns exist in codebase already
- **Phase 4:** All additions use Next.js documented patterns

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Single new library (shiki); all other decisions grounded in existing working codebase; npm registry verified version 4.0.2; official Next.js docs confirm Route Handler compatibility |
| Features | HIGH | Based on direct codebase audit for what exists vs what's missing; GitHub REST API docs for new endpoints; competitor analysis via WebSearch is MEDIUM but does not affect implementation decisions |
| Architecture | HIGH | Based on direct codebase inspection of all relevant source files; patterns are internally consistent and already working in production |
| Pitfalls | HIGH | Most verified against codebase + official GitHub docs; rate limit math is grounded in documented 5,000 req/hr limit; OAuth scope pitfall has a clear documented resolution |

**Overall confidence:** HIGH

### Gaps to Address

- **Trending repo ownership vs. import flow:** FEATURES.md identified two options for trending star/fork — (a) import repo first, or (b) direct GitHub API call without local DB record. Research recommends option (b) via `/api/github/star`. If product decisions later require trending-starred repos to appear in the vault, this decision needs revisiting in Phase 2.
- **Rate limit caching strategy:** Research recommends in-memory caching with ETag conditional requests. The exact cache implementation (Map in Route Handler module scope vs. a lightweight in-process store) is left to implementation. For a single-user local tool, a module-scope `Map<string, {data, etag, timestamp}>` is sufficient. Validate this approach does not cause issues with Next.js hot reload in dev mode.
- **Custom cyberpunk shiki theme:** STACK.md identifies an optional custom `cyberpunk.json` VS Code theme for shiki. This is a polish item with no dependency risk; flag it for Phase 3 as a stretch goal.

---

## Sources

### Primary (HIGH confidence)

- Direct codebase inspection: `src/` directory in `/c/Projects/tp1` — source of truth for what exists
- [GitHub REST API — Rate Limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) — 5,000 req/hr authenticated
- [GitHub REST API — Issues](https://docs.github.com/en/rest/issues/issues) — endpoint structure
- [GitHub REST API — Pull Requests](https://docs.github.com/en/rest/pulls/pulls) — endpoint structure
- [GitHub REST API — Commits](https://docs.github.com/en/rest/commits/commits) — endpoint structure
- [GitHub REST API — Starring](https://docs.github.com/en/rest/activity/starring) — `PUT /user/starred/{owner}/{repo}`
- [Scopes for OAuth Apps — GitHub Docs](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) — `public_repo` scope coverage
- [Shiki Next.js guide](https://shiki.style/packages/next) — server component pattern, Edge Runtime warning
- npm registry — `npm show shiki version` confirmed 4.0.2
- [How to Think About Security in Next.js — Next.js Blog](https://nextjs.org/blog/security-nextjs-server-components-actions) — server-side token handling
- [GitHub REST API 2026-03-10 changelog](https://github.blog/changelog/2026-03-12-rest-api-version-2026-03-10-is-now-available/) — breaking changes confirmation
- [X-Frame-Options / frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) — github.com iframe impossibility

### Secondary (MEDIUM confidence)

- [npm trends — shiki vs prism vs highlight.js](https://npmtrends.com/highlight.js-vs-prismjs-vs-shiki) — download comparison
- [Astral GitHub stars organizer](https://github.com/astralapp/astral) — competitor feature reference
- [NN/g Comparison Tables](https://www.nngroup.com/articles/comparison-tables/) — winner highlighting UX patterns
- [GitHub API 403 community discussion](https://github.com/orgs/community/discussions/178852) — 404 vs 403 behavior for private resources

---

*Research completed: 2026-03-15*
*Ready for roadmap: yes*
