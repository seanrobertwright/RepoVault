# Challenge Report: Features 1 & 2

**Challenger Agent Review**
**Date:** 2026-03-13
**Scope:** Feature 1 (GitHub Repo Viewer Pane) and Feature 2 (AI Repo Scout Chat)

---

## Feature 1: GitHub Repo Viewer Pane

A right-side slide-out panel showing a GitHub.com-like view (README rendering, file tree browser, clone/fork options) when clicking a repo card.

---

### Security & Privacy

#### S1.1 — GitHub Access Token Exposure to Client [Critical]

The current auth system in `src/lib/auth.ts` (lines 26-46) attaches the raw GitHub `access_token` directly to the session object via the `SessionWithToken` interface. The Repo Viewer Pane will need this token to fetch README content, file trees, and other live GitHub data. If the viewer pane is a client component (which it must be for slide-out interactivity), the token will be fetched client-side via `useSession()` or passed as a prop, **exposing it in the browser**.

Currently, the only route that accesses the token server-side is `src/app/api/trending/route.ts` (line 21) and `src/app/api/import/stars/route.ts` (line 18), which correctly retrieve it from Prisma on the server. But a client-side viewer pane would tempt implementers to pass the token down from the session.

**Suggestion:** All GitHub API calls for the viewer pane MUST go through server-side API routes (e.g., `/api/repos/[id]/readme`, `/api/repos/[id]/tree`). Never expose the token to the client. The existing pattern in `src/app/api/trending/route.ts` (fetching the token from `prisma.account` server-side) should be the model.

#### S1.2 — XSS via README Markdown Rendering [Critical]

Rendering arbitrary README markdown is one of the highest-risk XSS vectors in web applications. GitHub READMEs can contain:
- Raw HTML (`<script>`, `<iframe>`, `<img onerror="...">`, `<svg onload="...">`)
- JavaScript URLs (`[click me](javascript:alert(1))`)
- Data URIs embedding scripts
- HTML event handlers (`<div onclick="...">`)

The current codebase has zero markdown rendering capability — `package.json` has no markdown libraries. Whichever library is chosen (e.g., `react-markdown`, `marked`, `remark`) must be configured with strict sanitization.

**Suggestion:** Use `react-markdown` with `rehype-sanitize` using GitHub's own sanitization schema (`defaultSchema` from `hast-util-sanitize`). Explicitly disallow: `script`, `iframe`, `object`, `embed`, `form`, `input`, `style` tags, all `on*` event attributes, and `javascript:` URLs. Test with known XSS payloads from the OWASP cheat sheet.

#### S1.3 — No Rate Limiting on New API Routes [High]

The existing API routes (`src/app/api/repos/route.ts`, `src/app/api/repos/[id]/route.ts`) have **no rate limiting**. The viewer pane will add multiple new endpoints (README fetch, file tree fetch, file content fetch) that each proxy to GitHub's API. A malicious or buggy client could exhaust the user's GitHub API quota (5,000 requests/hour for authenticated users) rapidly by navigating through file trees.

**Suggestion:** Implement rate limiting middleware. At minimum, track GitHub API calls per user per minute and return 429 when thresholds are exceeded. Consider caching README/tree responses (they rarely change within a session) using Next.js `unstable_cache` or a simple in-memory LRU.

#### S1.4 — Missing Auth on Existing API Routes [High]

`src/app/api/repos/route.ts` (lines 6-9) and `src/app/api/repos/[id]/route.ts` (line 9) both have `// TODO: auth check` comments — they perform NO authentication. This means any unauthenticated request can read all repos in the database. The viewer pane feature should not be built on top of unauthenticated endpoints. These TODOs must be resolved first.

**Suggestion:** Add auth checks to all existing API routes before building new features on top of them. Follow the pattern in `src/app/api/repos/[id]/tags/route.ts` which correctly implements both auth and ownership verification.

---

### UX & Design Issues

#### U1.1 — Redundancy with Existing Repo Detail Page [High]

The `RepoCard` component (`src/components/dashboard/repo-card.tsx`, line 73-74) currently links to `/repos/${repo.id}`, which renders a full page via `src/app/(dashboard)/repos/[id]/page.tsx`. This page shows detailed repo info including tags, collections, notes, stats, and release info via the `RepoDetailPanel` component.

Adding a slide-out viewer pane creates two parallel ways to view repo details. Questions that must be answered:
- Does clicking a repo card now open the pane instead of navigating to `/repos/[id]`?
- If so, how do users access the notes/tags/collections functionality currently in `RepoDetailPanel`?
- If both exist, which is the "canonical" detail view?

**Suggestion:** Define a clear information hierarchy. The slide-out pane should be a quick-preview (README + file tree + clone URL), while `/repos/[id]` remains the management view (tags, collections, notes). Add an "Open Full View" button in the pane that navigates to `/repos/[id]`. Modify `RepoCard` to open the pane on click and link to the full page via a separate icon button.

#### U1.2 — Mobile Experience for Slide-Out Pane [High]

The current layout in `src/components/layout/app-shell.tsx` uses a `flex` layout with a sticky sidebar (`src/components/layout/sidebar.tsx`, width 240px or 64px collapsed). On mobile, the sidebar already consumes significant space. A right-side slide-out pane would:
- Overlap or push content off-screen on viewports < 768px
- Have no room to display alongside the sidebar
- Create a "sandwich" layout (sidebar + content + pane) that is unusable on phones

**Suggestion:** On mobile (< 768px), the viewer pane should be a full-screen modal overlay, not a slide-out panel. On tablet (768-1024px), it should overlay the main content. Only on desktop (> 1024px) should it be a true side panel. Use CSS media queries or a responsive hook. Implement swipe-to-dismiss for touch devices.

#### U1.3 — Focus Management and Accessibility [Medium]

The slide-out pane needs proper focus management:
- Focus must move to the pane when it opens
- Escape key must close the pane
- Focus must return to the triggering element (repo card) when the pane closes
- The pane must be announced to screen readers (use `role="dialog"` or `role="complementary"` with `aria-label`)
- File tree must be keyboard-navigable (arrow keys, Enter to expand/collapse)

**Suggestion:** Use a proper dialog/sheet pattern. Consider `@radix-ui/react-dialog` or implement the WAI-ARIA dialog pattern manually. The file tree should follow the WAI-ARIA TreeView pattern with `role="tree"`, `role="treeitem"`, and `aria-expanded`.

#### U1.4 — Loading States for GitHub Content [Medium]

README content and file trees are fetched from GitHub's API, which can take 500ms-2s per request. The current codebase shows inconsistent loading patterns:
- `src/app/(dashboard)/trending/trending-client.tsx` has a loading spinner
- `src/components/repos/repo-detail-panel.tsx` has no loading state (data comes from SSR)

The viewer pane needs loading skeletons for: README content, file tree, and clone URL sections. Without them, the pane will appear empty or flash.

**Suggestion:** Show a skeleton UI immediately when the pane opens (matching the layout of the final content). Use Suspense boundaries or loading states for each section independently, so the file tree can appear before the README finishes loading.

---

### Performance

#### P1.1 — README Image Loading [High]

The existing `fetchRepoReadmeImage` function in `src/lib/github.ts` (lines 226-284) already handles extracting and converting image URLs to `raw.githubusercontent.com` URLs. However, rendering a full README means loading ALL images, not just the first one. Concerns:
- Some READMEs have dozens of screenshots, badges, and diagrams
- Images from `raw.githubusercontent.com` have no CDN caching headers
- Large GIFs (demo recordings) can be 10-50MB
- External image URLs could be tracking pixels or slow servers

**Suggestion:** Proxy all README images through a Next.js API route or use `next/image` with a configured remote patterns allowlist. Implement lazy loading (`loading="lazy"`) for all images. Consider a max image count or total size limit.

#### P1.2 — File Tree for Large Repositories [High]

GitHub's Trees API returns all files in a repo in a single response for `recursive=1`. Repositories like `linux/linux` have over 70,000 files. Loading the entire tree:
- Takes 5-10 seconds on GitHub's API
- Produces a JSON response of 10-50MB
- Will crash the browser tab when rendering 70,000 tree nodes

**Suggestion:** Never use `recursive=1`. Fetch only the top-level tree initially, then lazy-load subdirectories when expanded (GET `/repos/{owner}/{repo}/git/trees/{sha}` for each directory). Implement virtual scrolling (e.g., `react-window`) for directories with > 100 items. Add a "This directory has N items" indicator for very large directories.

#### P1.3 — Bundle Size Impact of Markdown Rendering [Medium]

Adding a full markdown rendering pipeline will significantly increase the client bundle:
- `react-markdown`: ~30KB gzipped
- `remark-gfm` (GitHub Flavored Markdown): ~10KB
- `rehype-sanitize`: ~5KB
- `rehype-highlight` or `prism-react-renderer` (syntax highlighting): ~50-100KB
- Total: potentially 100-150KB added to the bundle

The current `package.json` has a lean dependency set. This increase could noticeably impact initial page load time.

**Suggestion:** Use dynamic imports (`next/dynamic`) to load the markdown renderer only when the viewer pane is opened. The pane component and its markdown dependencies should be in a separate code-split chunk. Consider using a lighter markdown renderer like `marked` + DOMPurify for simpler rendering, or render markdown server-side and send sanitized HTML to the client.

#### P1.4 — No Caching for GitHub API Responses [Medium]

Each time a user opens the viewer pane for the same repo, the README and file tree will be re-fetched from GitHub's API. The existing `githubFetch` function in `src/lib/github.ts` (line 83) uses bare `fetch()` with no caching.

**Suggestion:** Use GitHub's conditional request headers (`If-None-Match` with ETags, `If-Modified-Since`). Cache responses in memory (Map with TTL) or use Next.js data cache. READMEs and file trees are stable within a session — a 5-minute cache TTL is safe.

---

### Architecture & Integration

#### A1.1 — Navigation Pattern Conflict [Medium]

The `RepoCard` component (line 73) wraps the entire card in a `<Link href={/repos/${repo.id}}>`. Changing the click behavior to open a slide-out pane instead of navigating would require:
- Removing the `Link` wrapper (breaking existing behavior)
- Adding `onClick` handler with `e.preventDefault()` (inconsistent with Next.js patterns)
- Handling middle-click / cmd+click for "open in new tab" (users expect this with links)

**Suggestion:** Keep the `Link` wrapper for accessibility and right-click/cmd+click behavior. Add an `onClick` handler that calls `e.preventDefault()` and opens the pane for left-clicks only. Alternatively, add a separate "quick view" icon button on the card that opens the pane, leaving the card's click to navigate as before.

#### A1.2 — New API Routes Must Follow Existing Patterns [Medium]

The existing API route naming convention is:
- `/api/repos` — list/create
- `/api/repos/[id]` — get/update single
- `/api/repos/[id]/tags` — sub-resource
- `/api/repos/[id]/notes` — sub-resource
- `/api/import/stars` — actions

New routes for the viewer pane should follow this pattern:
- `/api/repos/[id]/readme` (NOT `/api/github/readme`)
- `/api/repos/[id]/tree` (NOT `/api/viewer/tree`)

The route handlers should follow the auth pattern in `src/app/api/repos/[id]/tags/route.ts` (checking session, verifying ownership).

**Suggestion:** Create routes at `src/app/api/repos/[id]/readme/route.ts` and `src/app/api/repos/[id]/tree/route.ts`. Use the repo's stored `owner` and `name` fields to construct GitHub API calls. Verify the repo belongs to the authenticated user.

---

### Edge Cases

#### E1.1 — Private Repos and Permission Errors [High]

The app imports repos via starred/forked lists, so the database may contain private repos. The GitHub access token in `src/lib/auth.ts` requests `scope: "read:user repo"` (line 15), which grants access to private repos. However:
- The token could be revoked or permissions reduced after import
- Organization repos may have additional access restrictions
- The viewer pane should gracefully handle 404 (repo deleted), 403 (no access), and 401 (token expired)

**Suggestion:** Implement error-specific UI states in the viewer pane: "This repository is private and your access has been revoked", "This repository has been deleted", etc. Do not show a generic error. Update the `GitHubApiError` handler in `src/lib/github.ts` to differentiate these cases.

#### E1.2 — Empty Repos (No README, No Files) [Medium]

New or empty repos have:
- No README (GitHub API returns 404)
- An empty tree (no files)
- No default branch

The viewer pane must handle this gracefully rather than showing empty panels.

**Suggestion:** Show a "This repository is empty" state with a link to the repo on GitHub. For repos with files but no README, show the file tree normally and display "No README found" in the content area.

#### E1.3 — Archived Repos and Clone/Fork Options [Medium]

The `Repo` model (`prisma/schema.prisma`, line 73) tracks `isArchived`. Archived repos:
- Can be cloned but not pushed to
- Cannot be forked (GitHub returns an error)
- Should not show a "Fork" button

**Suggestion:** Check `repo.isArchived` and conditionally hide/disable the Fork button. Show a visual indicator (the existing archived badge pattern from `repo-detail-panel.tsx` line 278-283 can be reused).

#### E1.4 — Very Large READMEs [Low]

Some READMEs are extremely long (e.g., awesome-lists with 5,000+ links). Rendering these as markdown will:
- Take 1-3 seconds to parse and render
- Create thousands of DOM nodes
- Make the pane scrolling janky

**Suggestion:** Truncate READMEs after a threshold (e.g., 50KB or 500 lines) with a "Show full README on GitHub" link. Alternatively, render in a virtualized container.

---

## Feature 2: AI Repo Scout Chat

A chat interface where users describe what they want to build, and AI searches GitHub for relevant repos with explanations.

---

### Security & Privacy

#### S2.1 — Chat Message Injection / Prompt Injection [Critical]

User chat messages will be sent to an AI backend. Without proper handling:
- Users could inject prompts that cause the AI to ignore instructions and return harmful content
- Messages containing code snippets (common in this context) could include executable scripts
- If chat messages are rendered with markdown, XSS applies here too

The existing trending feature (`src/app/api/trending/route.ts`) sends user data to a Python backend at `http://127.0.0.1:8008/api/recommendations` (line 53) but only sends repo metadata (names, descriptions, languages) — not arbitrary user text. The chat feature introduces free-form user input for the first time.

**Suggestion:** Sanitize chat messages before display (HTML-encode at minimum). Implement input length limits (e.g., 2000 characters). On the AI backend, use system prompts that instruct the model to only return repo recommendations, never execute code or return raw HTML. Validate AI responses match the expected schema before rendering.

#### S2.2 — Chat History Storage and Privacy [High]

If chat messages are stored in the database:
- They may contain sensitive project descriptions or proprietary information
- Users should be able to delete their chat history
- Data retention policies must be clear
- The schema changes need a migration

The current Prisma schema (`prisma/schema.prisma`) has no chat-related models. Adding them changes the database schema.

**Suggestion:** If storing chat history, add a `ChatSession` and `ChatMessage` model with proper `userId` foreign keys and cascade deletes. Add a "Clear History" button. Consider NOT storing chat history at all — generate fresh results each time. If storing, encrypt sensitive fields at rest.

#### S2.3 — GitHub API Token Used for Search [Medium]

The chat feature will use GitHub's Search API to find repos. The Search API has a stricter rate limit (30 requests/minute for authenticated users, 10 for unauthenticated). If multiple users are chatting simultaneously, the shared rate limit could be exhausted quickly.

**Suggestion:** Track search API usage separately from regular API usage. Show the user when they're approaching the limit. Queue search requests if the rate limit is hit rather than failing immediately. Consider caching search results for identical or similar queries.

---

### UX & Design Issues

#### U2.1 — Relationship to Existing Trending/Recommendations Feature [High]

The app already has a "Trending Repos" feature (`src/app/(dashboard)/trending/`) that uses AI to recommend repos based on user interests. The "AI Repo Scout Chat" is conceptually very similar — both use AI to suggest GitHub repos.

This creates user confusion:
- "Trending Repos" = AI-powered recommendations based on existing repos
- "AI Repo Scout Chat" = AI-powered recommendations based on a text query
- Both appear in the sidebar (if a nav item is added)
- Users won't know which to use

**Suggestion:** Either merge the features (add a chat input to the trending page: "Or describe what you're looking for...") or clearly differentiate them in the sidebar with descriptive labels. Consider making the chat a modal/overlay accessible from any page rather than a separate sidebar item, to avoid cluttering navigation.

#### U2.2 — No Results / Poor Results UX [High]

GitHub Search API can return zero results for niche queries. The AI might also fail to find relevant repos. Current trending client (`trending-client.tsx`) handles empty results (line 76-81) with a simple message. The chat feature needs more nuanced handling:
- Zero GitHub results for the query
- AI cannot find relevant repos among results
- AI returns repos that don't match the user's intent
- Network timeout (the trending route already has a 10-minute timeout — line 51)

**Suggestion:** Implement tiered responses: (1) If zero results, suggest query refinements; (2) If few results, show them with caveats; (3) Allow users to refine their request in follow-up messages. Show clear feedback when the AI is searching ("Searching GitHub for repositories matching your description...").

#### U2.3 — Chat Response Streaming [Medium]

If the AI response is not streamed, users will stare at a blank chat bubble for 5-15+ seconds while the AI processes. The trending feature already takes "10-15 seconds" per its loading message (`trending-client.tsx`, line 54). A chat interface makes latency feel even worse because users expect real-time conversation.

**Suggestion:** Stream AI responses using Server-Sent Events (SSE) or the Web Streams API. Show partial results as they arrive. At minimum, show a typing indicator with progress stages ("Searching GitHub...", "Analyzing results...", "Generating recommendations...").

#### U2.4 — Chat Accessibility [Medium]

Chat interfaces have specific accessibility requirements:
- Messages must be in a `role="log"` region with `aria-live="polite"`
- New messages must be announced to screen readers
- The input field must have proper labeling
- Keyboard users must be able to navigate between messages
- Focus management when new messages appear (don't steal focus from input)

**Suggestion:** Follow the WAI-ARIA chat/log pattern. Use `aria-live="polite"` on the message container. Ensure the send button has an accessible label. Support Enter to send and Shift+Enter for multiline input.

---

### Performance

#### P2.1 — Multiple GitHub API Calls per Chat Message [High]

A single chat message could trigger:
1. GitHub Search API call (to find repos)
2. Multiple repo detail fetches (for each result)
3. AI processing (sending search results + user query to the AI backend)
4. Potentially README fetches for context

This could easily be 10-20 API calls per user message, rapidly consuming the rate limit.

**Suggestion:** Limit the number of search results processed (e.g., top 10). Batch API calls where possible. Cache search results. Show the user how many API calls remain. Consider using GitHub's GraphQL API which can fetch multiple repos' data in a single request.

#### P2.2 — AI Backend Dependency and Availability [High]

The trending feature already depends on a Python AI backend at `http://127.0.0.1:8008` (`src/app/api/trending/route.ts`, line 53). The chat feature will also need this backend. If the backend is down:
- The trending page shows an error (line 79: "Python AI Agent is not responding")
- The chat would show errors for every message
- There's no fallback

**Suggestion:** Implement a health check for the AI backend before showing the chat UI. If the backend is unavailable, show a clear message and optionally fall back to a non-AI search (just GitHub Search API results without AI analysis). Add a retry mechanism with exponential backoff.

#### P2.3 — Chat State Management [Medium]

The existing app uses minimal client state (React `useState` in individual components). Chat requires managing:
- Message history (potentially large)
- Loading states per message
- Error states per message
- Streaming state
- Scroll position

**Suggestion:** Use `useReducer` for chat state management rather than multiple `useState` calls. Consider `useSWR` or `react-query` for API state management (already not in the dependency list — be mindful of bundle size). Keep chat state in the component tree; avoid adding a state management library for just this feature.

---

### Architecture & Integration

#### A2.1 — Database Schema Changes [High]

If chat history is persisted, the Prisma schema needs new models. The current database uses SQLite (`prisma/schema.prisma`, line 8: `provider = "sqlite"`). Schema changes require a migration. Concerns:
- SQLite has limitations on concurrent writes (relevant if chat messages are stored frequently)
- The migration must be backward compatible (additive only)
- Chat messages could grow the database significantly over time

**Suggestion:** If adding chat models, make the migration purely additive (new tables only, no changes to existing tables). Add indexes on `userId` and `createdAt` for efficient queries. Consider a TTL/cleanup job for old chat sessions. Test with SQLite's write concurrency limits.

#### A2.2 — API Route for Chat [Medium]

The chat feature needs a new API route. Based on existing patterns:
- It should be at `/api/chat` or `/api/scout` (NOT `/api/ai/chat`)
- It should authenticate using the session pattern from `src/app/api/repos/[id]/tags/route.ts`
- It should use POST for sending messages
- It should handle streaming responses if implemented

**Suggestion:** Create `/api/scout/route.ts` for the chat endpoint. Use POST with `{ message: string, sessionId?: string }`. Return results in a format consistent with the trending endpoint's response shape. For streaming, use `ReadableStream` in the Next.js response.

#### A2.3 — Sidebar Navigation Integration [Low]

The sidebar (`src/components/layout/sidebar.tsx`) has 7 items already. Adding another nav item increases visual clutter. The nav items array (line 22-30) would need a new entry.

**Suggestion:** Consider making the chat accessible via a floating action button (FAB) or a keyboard shortcut (Cmd+K style) rather than a sidebar item. This keeps the navigation clean and makes the chat feel like an overlay tool rather than a separate page.

---

### Edge Cases

#### E2.1 — GitHub API Quota Exhaustion [High]

The GitHub Search API has a hard limit of 30 requests/minute. With an active chat conversation, a user could easily hit this limit. When exhausted:
- The `githubFetch` function (`src/lib/github.ts`, lines 99-111) throws a `GitHubApiError` with the reset timestamp
- But the chat UI needs to handle this gracefully, not just show an error

**Suggestion:** Before each search, check remaining rate limit (`x-ratelimit-remaining` header from previous responses). If near the limit, warn the user. If exhausted, show the reset time and queue the request. Consider using unauthenticated requests as a fallback (10/minute, but doesn't consume the user's quota).

#### E2.2 — Adversarial or Nonsensical Queries [Medium]

Users might enter:
- Empty messages
- Very long messages (paste an entire article)
- Non-English text
- Code snippets instead of descriptions
- Repeated identical queries

**Suggestion:** Validate input length (min 3 chars, max 2000 chars). Debounce or rate-limit submissions (max 1 per 5 seconds). Handle non-English gracefully (GitHub Search works with non-English terms). Detect and short-circuit duplicate consecutive queries.

#### E2.3 — AI Hallucination of Repositories [Medium]

The trending feature already handles this (`src/app/api/trending/route.ts`, line 89: `filter((r: any) => r.githubId)`). The AI might recommend repos that don't exist. In the chat context, this is more likely because the user's query could lead the AI to "invent" plausible repo names.

**Suggestion:** Always validate AI-recommended repos against GitHub's API before displaying them. Show only repos that actually exist. If the AI returns repo names not in the search results, fetch them individually and handle 404s. Display a note: "Verified on GitHub" for each result.

#### E2.4 — Context Window Limits in Long Conversations [Low]

Long chat conversations will accumulate context. Sending the entire chat history to the AI backend for each message will eventually exceed token limits. The AI's responses may degrade as context grows.

**Suggestion:** Implement a sliding window — only send the last N messages (e.g., 10) to the AI backend. Summarize older messages if needed. Allow users to "start a new conversation" to reset context. Show a message count indicator.

---

## Must Fix Before Merge

These issues must be resolved before either feature is merged:

| # | Feature | Issue | Severity | Description |
|---|---------|-------|----------|-------------|
| 1 | Both | S1.4 | **Critical** | Existing API routes (`/api/repos`, `/api/repos/[id]`) have NO authentication. Fix these before building new features on top. |
| 2 | F1 | S1.1 | **Critical** | GitHub access token MUST NOT be exposed to the client. All GitHub API calls must go through server-side API routes. |
| 3 | F1 | S1.2 | **Critical** | README markdown rendering MUST use sanitization (e.g., `rehype-sanitize`) to prevent XSS. This is a hard requirement, not optional. |
| 4 | F2 | S2.1 | **Critical** | Chat messages (user input) must be sanitized before rendering and before being sent to the AI. Input length limits must be enforced. |
| 5 | F1 | P1.2 | **High** | File tree MUST NOT use `recursive=1`. Lazy-load subdirectories on expand. Without this, large repos will crash the browser. |
| 6 | F1 | U1.1 | **High** | The relationship between the viewer pane and the existing `/repos/[id]` page must be clearly defined before implementation begins, not after. |
| 7 | F2 | U2.1 | **High** | The relationship between "AI Repo Scout Chat" and the existing "Trending Repos" feature must be clearly differentiated to avoid user confusion. |
| 8 | F1 | U1.2 | **High** | Mobile experience must be designed before implementation. A slide-out pane is unusable on mobile without a full-screen fallback. |
| 9 | Both | S1.3 | **High** | Rate limiting must be implemented on all new API routes to prevent GitHub API quota exhaustion. |
| 10 | F2 | P2.2 | **High** | The AI backend health check and fallback behavior must be defined. The current pattern (hard error if backend is down) is unacceptable for a chat feature. |
