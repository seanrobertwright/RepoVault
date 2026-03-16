# Stack Research

**Domain:** GitHub repository dashboard — v1.0 Polishing milestone additions
**Researched:** 2026-03-15
**Confidence:** HIGH (for new additions), HIGH (existing stack validated by codebase)

---

## Context: What Already Exists

The following are in `package.json` and working — do NOT re-evaluate or re-install:

| Technology | Version | Role |
|------------|---------|------|
| Next.js | 16.1.6 | App Router framework |
| React / React DOM | 19.2.3 | UI layer |
| TypeScript | ^5 | Type safety |
| Tailwind CSS | ^4.2.1 | Styling |
| Prisma + @prisma/client | ^7.4.1 | ORM |
| @libsql/client | ^0.17.0 | SQLite driver |
| NextAuth | ^5.0.0-beta.30 | GitHub OAuth + session |
| @auth/prisma-adapter | ^2.11.1 | NextAuth <-> Prisma bridge |
| lucide-react | ^0.575.0 | Icons |
| react-markdown | ^10.1.0 | Markdown rendering |
| remark-gfm | ^4.0.1 | GFM tables/tasks in markdown |
| rehype-raw | ^7.0.0 | Raw HTML pass-through |
| rehype-sanitize | ^6.0.0 | XSS-safe HTML in markdown |

**GitHub API access pattern already established:** All GitHub API calls proxy through Next.js Route Handlers using the session's `accessToken` from NextAuth. This pattern is working for contents, readme, star, fork, github-info, and trending endpoints. The `lib/github.ts` utility handles pagination, error normalization, and rate limit headers.

---

## New Capabilities Required for v1.0 Polishing

The milestone adds three new capability categories:
1. **Embedded GitHub views** — issues/PRs list, commit history, file content viewing with syntax highlighting
2. **Dashboard filters** — starred/forked toggles and language selector (purely client-side, no new libs needed)
3. **Trending actions** — star/fork buttons on trending page (API routes already exist at `/api/repos/[id]/star` and `/api/repos/[id]/fork`; trending repos are not tracked in DB, so these need a different pattern)

---

## Recommended Stack Additions

### Core Addition: Syntax Highlighting

| Library | Version | Purpose | Why |
|---------|---------|---------|-----|
| `shiki` | ^4.0.2 | Code syntax highlighting in file viewer | VS Code-quality highlighting using TextMate grammars. Runs as a server-side async function in Next.js Route Handlers — zero client bundle impact. The file content API endpoint (`/api/repos/[id]/contents`) can return pre-highlighted HTML. Confirmed current version 4.0.2 on npm registry. |

**Why shiki over alternatives:**

- `react-syntax-highlighter` — ships its entire grammar bundle to the client (adds ~800KB). Since file viewing is triggered from a client component, all highlighting work must stay server-side to avoid this. Shiki runs in the Route Handler, client gets HTML.
- `prismjs` — client-side only without extra effort; theming requires loading CSS; not optimized for server rendering.
- `highlight.js` — same client-side limitation; language detection is automatic but grammar quality is lower than shiki's VS Code engine.

**Shiki in this project's pattern:** The existing `/api/repos/[id]/contents` route already fetches file content from GitHub and decodes base64. Add shiki highlighting there — detect language from file extension, return `{ content: string, highlighted: string | null }`. The client renders pre-highlighted HTML when available, falls back to plain `<pre>` for unsupported types (images, binaries).

**Integration note:** Shiki 4.x works in Next.js Route Handlers without any `next.config.ts` changes. The warning about Edge Runtime does not apply — this project uses Node.js serverless runtime. Confidence: HIGH (verified via npm, shiki.style docs, and Next.js compatibility confirmation).

---

### No Additional Libraries Needed for These Features

#### Dashboard Filters (starred/forked/language)

The filter infrastructure already exists:
- `FilterChip` type already has `"source"` type (handles starred/forked — repos have `source: "star" | "fork"` field)
- `FilterChip` type already has `"language"` type
- `DashboardClient` already applies both filter types in `useMemo`
- `FilterChips` component renders and removes chips

What is MISSING is the UI to add these filters — a filter selector component. This is pure React with Tailwind, no new library needed. The language list comes from the repo data already loaded on the page (`initialRepos.map(r => r.language).filter(Boolean)`).

#### Issues / PR / Commit History Views

New GitHub API endpoints needed (all Route Handlers, same pattern as existing):
- `GET /api/repos/[id]/issues` — proxies `GET /repos/{owner}/{repo}/issues`
- `GET /api/repos/[id]/pulls` — proxies `GET /repos/{owner}/{repo}/pulls`
- `GET /api/repos/[id]/commits` — proxies `GET /repos/{owner}/{repo}/commits`

GitHub REST API version `2022-11-28` is what the project already uses. A newer version `2026-03-10` exists but introduces breaking changes — do not adopt it. Stick with `2022-11-28` for consistency. Confidence: HIGH (verified from GitHub Docs and changelog).

No library needed for rendering: issues and PRs are JSON lists rendered as custom styled cards. Commit history is a list of objects. React Markdown (already installed) handles issue/PR body rendering if needed.

#### Trending Star/Fork Buttons

Trending repos are fetched from GitHub's search API and are NOT stored in the local SQLite DB. The existing star/fork API routes (`/api/repos/[id]/star`, `/api/repos/[id]/fork`) require a DB `id`.

For trending repos, implement direct-to-GitHub API proxy routes that accept `owner` and `name` params instead of a DB `id`:
- `POST /api/github/star` with body `{ owner, name, starred: boolean }`
- `POST /api/github/fork` with body `{ owner, name }`

No new libraries needed — same `fetch` + session token pattern.

---

## What NOT to Add

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `@octokit/rest` or `@octokit/core` | Adds a dependency for something the project already does manually with typed fetch wrappers in `lib/github.ts`. The existing pattern is simpler and avoids a large package with its own version lifecycle. | The existing `githubFetch()` utility in `lib/github.ts` — extend it |
| `react-syntax-highlighter` | Sends the entire grammar + theme bundle to the client (~800KB+). Defeats the purpose of using Next.js server patterns. | `shiki` in Route Handlers (server-only) |
| `react-query` / `swr` / `@tanstack/query` | Overkill for a local-only personal tool with simple fetch patterns. The project currently uses `useEffect` + `useState` for data fetching, which is adequate for the scope. | Native `fetch` with `useEffect` |
| Virtualization (`react-virtuoso`, `@tanstack/react-virtual`) | Commit history and issues lists will be paginated (30 items per page — GitHub API default). No infinite scroll needed for a personal tool managing 50-200 repos. | GitHub API pagination — load next page on button click |
| `iframe` embeds of GitHub pages | The old web terminal was an iframe; it was dead code and is being removed. Issues/PRs/commits must use the GitHub API + custom UI, not iframes. Iframes break the cyberpunk theme, have CSP issues, and have no value in a local app. | Custom UI with GitHub REST API |
| GraphQL / GitHub GraphQL API | The project uses REST exclusively. GraphQL would require a different client and response parsing strategy. REST supports all needed endpoints for this milestone. | GitHub REST API v3 |

---

## Installation

```bash
# Only new package needed
npm install shiki
```

Everything else for the milestone features is achievable with existing dependencies + new Route Handlers and React components.

---

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| `shiki@^4.0.2` | Next.js 16, Node.js runtime | Works in Route Handlers. Do NOT use in Edge Runtime. No next.config.ts changes needed. |
| GitHub REST API `2022-11-28` | All new endpoints | New `2026-03-10` API version exists but introduces breaking changes — avoid for this milestone. |

---

## GitHub API Endpoints for New Features

All use existing auth pattern: `Authorization: Bearer ${session.accessToken}`, `X-GitHub-Api-Version: 2022-11-28`.

| Feature | GitHub Endpoint | Params |
|---------|----------------|--------|
| Issues list | `GET /repos/{owner}/{repo}/issues` | `state=open\|closed\|all`, `per_page=30`, `page=N` |
| Pull requests list | `GET /repos/{owner}/{repo}/pulls` | `state=open\|closed\|all`, `per_page=30`, `page=N` |
| Commit list | `GET /repos/{owner}/{repo}/commits` | `per_page=30`, `page=N` |
| File content (raw) | `GET /repos/{owner}/{repo}/contents/{path}` | Already proxied; add shiki on response |
| Star a repo (by name) | `PUT /user/starred/{owner}/{repo}` | No body |
| Unstar a repo (by name) | `DELETE /user/starred/{owner}/{repo}` | No body |
| Fork a repo (by name) | `POST /repos/{owner}/{repo}/forks` | No body required |

Rate limits: 5,000 requests/hour for authenticated users (the OAuth token from NextAuth). Cache aggressively — issues and commit lists can be cached for 5 minutes in-memory or via `next: { revalidate: 300 }` on fetch calls.

---

## Shiki Integration Pattern

```typescript
// In /api/repos/[id]/contents/route.ts — extend the existing handler
import { codeToHtml } from "shiki";

// After fetching file content from GitHub and decoding base64:
const ext = path.split(".").pop()?.toLowerCase() ?? "";
const langMap: Record<string, string> = {
  ts: "typescript", tsx: "tsx", js: "javascript", jsx: "jsx",
  py: "python", rs: "rust", go: "go", md: "markdown",
  json: "json", yml: "yaml", yaml: "yaml", css: "css",
  html: "html", sh: "bash", toml: "toml",
};
const lang = langMap[ext] ?? "text";

let highlighted: string | null = null;
if (lang !== "text") {
  highlighted = await codeToHtml(rawContent, {
    lang,
    theme: "github-dark", // or a custom theme matching cyberpunk palette
  });
}

return NextResponse.json({ content: rawContent, highlighted, lang });
```

The client component renders `<div dangerouslySetInnerHTML={{ __html: highlighted }} />` when `highlighted` is present, otherwise falls back to `<pre>{content}</pre>`. Shiki produces self-contained HTML with inline styles — no CSS file needed.

**Custom cyberpunk theme option:** Shiki supports custom themes via JSON (same format as VS Code theme files). A one-time `cyberpunk.json` theme can be created using the neon palette (`#ff2d95`, `#00f0ff`, `#b44dff`, `#39ff14`) for a fully on-brand code viewing experience. This is optional polish, not a dependency change.

---

## Sources

- npm registry — `npm show shiki version` confirmed 4.0.2 (HIGH confidence, direct registry query)
- [Shiki Next.js guide](https://shiki.style/packages/next) — server component pattern, Edge Runtime warning (HIGH confidence, official docs)
- [GitHub REST API — Issues](https://docs.github.com/en/rest/issues/issues) — endpoint structure (HIGH confidence, official docs)
- [GitHub REST API — Pull Requests](https://docs.github.com/en/rest/pulls/pulls) — endpoint structure (HIGH confidence, official docs)
- [GitHub REST API — Commits](https://docs.github.com/en/rest/commits/commits) — endpoint structure (HIGH confidence, official docs)
- [GitHub REST API — Rate Limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) — 5,000 req/hr authenticated (HIGH confidence, official docs)
- [GitHub REST API 2026-03-10 changelog](https://github.blog/changelog/2026-03-12-rest-api-version-2026-03-10-is-now-available/) — new version exists with breaking changes (HIGH confidence, official changelog)
- [npm trends — shiki vs prism vs highlight.js](https://npmtrends.com/highlight.js-vs-prismjs-vs-shiki) — download comparison (MEDIUM confidence, third-party trends)
- [npm-compare — syntax highlighters](https://npm-compare.com/highlight.js,prismjs,react-syntax-highlighter,shiki) — bundle size and performance comparison (MEDIUM confidence)

---
*Stack research for: RepoVault v1.0 Polishing — embedded GitHub views and dashboard filters*
*Researched: 2026-03-15*
