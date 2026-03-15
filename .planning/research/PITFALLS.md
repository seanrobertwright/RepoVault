# Pitfalls Research

**Domain:** GitHub dashboard app — embedded views, dashboard filters, comparison UX, feature removal (Next.js App Router)
**Researched:** 2026-03-15
**Confidence:** HIGH (most findings verified against codebase + official docs)

---

## Critical Pitfalls

### Pitfall 1: GitHub API Rate Limit Exhaustion from Uncached Contents Requests

**What goes wrong:**
The existing `/api/repos/[id]/contents` route proxies every request directly to `api.github.com` with no caching. Each file tree navigation click — opening a folder, clicking back, switching repos in the pane — fires a fresh authenticated request. When adding Issues/PRs/Commits tabs to the embedded viewer, each tab switch will fire additional requests. With 5,000 requests/hour per authenticated user and directory listings counted individually, a user spending 10 minutes browsing code, issues, and commits can exhaust the quota or hit secondary rate limits (900 points/minute).

**Why it happens:**
The contents route was built as a thin proxy without response caching because it worked fine for the initial feature. Adding three more data-heavy tabs (issues, PRs, commits) multiplies request volume without adding caching infrastructure.

**How to avoid:**
Cache GitHub API responses in-process or in SQLite keyed by `(owner/repo/path/etag)`. Use GitHub's conditional request mechanism: send `If-None-Match: <etag>` on repeat fetches; a 304 response costs minimal rate limit. For issues and PRs, cache paginated results with a TTL (5–15 minutes is appropriate for a personal tool). Add `X-RateLimit-Remaining` header inspection to all proxy routes and return a friendly error before hitting zero.

**Warning signs:**
- `429` or `403` responses appearing in browser network tab during code browsing
- Rate limit headers showing rapid decline during normal use
- Users see spinner forever when switching between multiple repos in the pane

**Phase to address:**
Phase building embedded GitHub views (Issues/PRs/Commits tabs) — implement caching before adding the new tabs, not after.

---

### Pitfall 2: OAuth Scope Insufficient for Trending Repo Star/Fork Actions

**What goes wrong:**
The app currently requests `scope: "read:user repo"`. The `repo` scope covers private repos. Starring a public repo requires `public_repo` scope. Forking works under `repo` scope. If the scope was ever changed or a user re-authenticates with different scope, the star action silently fails or returns a 403. The trend feature adds star/fork buttons — if the token scope doesn't cover starring, the button appears functional but the action fails with no clear error shown to the user.

**Why it happens:**
GitHub's scope model is not granular — you can't request "star only" without `public_repo`. The current scope `repo` actually does include `public_repo` as a superset, so this may be fine today. The risk is if scope is ever tightened or the star endpoint returns a different error code that the UI doesn't handle gracefully.

**How to avoid:**
Verify the star endpoint returns a clear error that the UI surfaces (not silently swallows). The current `toggleStar` in `repo-actions.tsx` already reverts optimistic state on error — apply the same pattern to the trending star/fork buttons. Add a scope check on the settings page showing which GitHub permissions are active.

**Warning signs:**
- Star button appears to toggle but count doesn't change on GitHub
- Fork button spins then silently resets
- No error message displayed to user on API failure

**Phase to address:**
Phase adding trending repo action buttons — test star/fork against the actual OAuth token before shipping.

---

### Pitfall 3: Incomplete Terminal Removal Leaving Dead References

**What goes wrong:**
The terminal feature exists in four places: `src/app/(dashboard)/terminal/page.tsx` (the route), `src/components/layout/sidebar.tsx` (nav link + `Terminal` icon import), `src/lib/scout-ai.ts` (possible reference), and potentially any middleware or auth guards that treat `/terminal` as a protected route. Deleting only the page file leaves a broken nav link, a dangling import, and potentially a TypeScript error if the `Terminal` icon import is now unused.

**Why it happens:**
Features in Next.js App Router are distributed across route files, layout components, and navigation — deletion requires touching all of them. Developers often delete the page and miss the sidebar, or miss that the icon import needs to be cleaned up.

**How to avoid:**
Delete in this order: (1) remove `{ href: "/terminal", label: "Terminal", icon: Terminal }` from `navItems` in `sidebar.tsx`, (2) remove the `Terminal` icon import if unused, (3) delete `src/app/(dashboard)/terminal/` directory entirely, (4) run `tsc --noEmit` to catch any remaining references, (5) search codebase for the string "terminal" and "7681" to catch any leftover references.

**Warning signs:**
- TypeScript build passes but sidebar still shows "Terminal" link
- `grep -r "terminal"` finds hits in files you didn't touch
- Build succeeds locally but a nav item 404s

**Phase to address:**
Feature removal phase — treat this as a mini-checklist, not a single file delete.

---

### Pitfall 4: Filter State Not Wired to the Filter Trigger UI

**What goes wrong:**
The `FilterChips` component in `dashboard-client.tsx` renders active filters and allows removing them. The `filteredRepos` logic correctly handles `language`, `source`, and `tag` filter types. However, there is currently no UI that adds filters to the state — the chips can only be removed, not added. If the new filter controls (starred toggle, forked toggle, language dropdown) add filters using a `type` value that doesn't match the switch cases in `filteredRepos`, filtering silently does nothing and the chip shows but no repos are filtered.

**Why it happens:**
The filter system was partially scaffolded — the chip display and removal logic exists, but the input controls were deferred. Adding new controls requires understanding the exact `type` string values the filtering logic expects.

**How to avoid:**
Before adding filter controls, audit `dashboard-client.tsx`'s `filteredRepos` logic and confirm the exact type strings it handles (`"language"`, `"source"`, `"tag"`). Starred repos are `source === "star"` and forked repos are `source === "fork"` — the filter controls must emit `{ type: "source", label: "star" }` and `{ type: "source", label: "fork" }` respectively to match. Do not add a new type like `"starred"` — it would not match any existing case.

**Warning signs:**
- Filter chip appears when clicking "Starred" but repo count doesn't change
- Multiple filters of the same type stack instead of replace
- "Clear all" button disappears when only one filter is active (existing logic: `filters.length > 1` gate)

**Phase to address:**
Dashboard filters phase — read the filtering logic before writing any filter control component.

---

### Pitfall 5: GitHub Issues/PRs for Private Repos Return 404 (Not 403)

**What goes wrong:**
When building Issues/PRs tabs in the embedded viewer, developers test against their own public repos and it works. When users load a private repo they own, GitHub returns `404 Not Found` (not `403 Forbidden`) for unauthenticated or insufficiently-scoped requests to private resources — this is intentional GitHub security behavior to not confirm resource existence. The error message "Failed to load" looks the same whether the API call failed due to a scope issue or a genuine 404.

**Why it happens:**
GitHub deliberately returns 404 for private resources when scope is insufficient. The current `repo` OAuth scope should cover this user's own private repos, but issues/PRs on repos they've starred (but don't own) will 404 with no helpful error.

**How to avoid:**
In the Issues/PRs tab implementation, distinguish between repos the user owns vs repos they're tracking. For non-owned repos, link directly to GitHub issues page rather than proxying the API (this aligns with the hybrid approach in the PROJECT.md). Only proxy issues/PRs for repos where `repo.owner === session.user.githubUsername`.

**Warning signs:**
- Issues tab shows "No issues found" for repos that clearly have open issues
- Network tab shows 404 from the proxy route on a starred external repo
- Users report PRs working on their own repos but not on starred repos

**Phase to address:**
Embedded GitHub views phase — design the hybrid scope (own vs external repos) before implementing the API routes.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| No response caching on `/api/repos/[id]/contents` | Simple proxy, easy to reason about | Rate limit exhaustion as more tabs hit the API | Not acceptable once Issues/PRs/Commits tabs are added |
| Hardcoded `main` branch in download URL (`repo-actions.tsx` line 86) | Simple implementation | ZIP download 404s for repos with `master` or other default branches | Fix when polishing repo actions |
| `try { } catch { /* ignore */ }` in compare client | Avoids error UI complexity | Silent failures — users don't know why save/share didn't work | Acceptable for MVP, add feedback for polish phase |
| `exec`/`execAsync` in trending API route | Allows Claude CLI subprocess calls | Security risk if any user input reaches the exec call | Audit carefully — never interpolate user data into shell commands |
| Filter chips allow duplicate type+label combinations | Simpler add logic | Two "language: TypeScript" chips both active but only one needed | Fix when adding filter controls |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GitHub Contents API | Fetching file content and directory listing with the same endpoint — the response shape is completely different (object vs array) | Check `Array.isArray(data)` before processing; the existing `file-tree.tsx` does this correctly — preserve this pattern in new routes |
| GitHub Issues API | Assuming `state=open` is the only useful filter; not paginating — GitHub returns max 30 issues by default | Add `per_page=100` and implement pagination or link-out for repos with many issues |
| GitHub Commits API | `GET /repos/{owner}/{repo}/commits` returns author info as a nested object that can be `null` for commits by deleted accounts | Always null-check `commit.author`, `commit.committer` before rendering |
| NextAuth session | Accessing `session.accessToken` in client components — it is not exposed to the client by default; only server-side `auth()` returns the extended `SessionWithToken` | Always proxy GitHub API calls through Next.js API routes, never call GitHub from client components with the token |
| Prisma SQLite | Running migrations while `npm run dev` is active on Windows — file lock errors | Stop dev server before running `prisma migrate dev` |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Each repo card in the dashboard triggers its own star-status check | Page load fires N API calls to `/api/repos/[id]/star` where N = number of repos shown | The star check currently only runs when the viewer pane is opened (not on card load) — keep it this way; don't add per-card star status checks | Immediately if star status is moved to cards |
| Re-fetching all repos on every dashboard filter change | Slow filter response, unnecessary DB load | The current pattern (load all repos once server-side, filter client-side) is correct for 50-200 repos — preserve it, don't convert to server-side filtering | Unnecessary for this scale; only reconsider at 10,000+ repos |
| Issues/PRs tabs fetch on every tab switch | Spinner on every "Issues" click even if just visited | Cache tab data in component state keyed by `repoId`; only fetch if `cache[repoId]` is missing or stale | Immediately annoying without caching |
| Comparison chart re-renders on every state update | Charts flash/re-render while typing in repo selector | `useMemo` on chart data is already in place — ensure new UX improvements don't introduce new state that bypasses the memos | When adding new interactive comparison controls |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Passing GitHub access token from server session to client component props | Token exposed in client bundle / React DevTools | Never pass `session.accessToken` as a prop to any Client Component — always call GitHub through Next.js API routes (server-side proxy) |
| Rendering raw GitHub file content as HTML | XSS if a repo contains a malicious HTML/SVG file | Always render file content inside a `<pre>` tag (existing implementation does this correctly) — never use `dangerouslySetInnerHTML` for file content |
| Using `exec`/`execAsync` with any user-controlled data in the trending route | Remote code execution | Audit `scout-ai.ts` and the trending route — confirm no user input reaches the `exec` call; the current implementation appears to use it for Claude CLI subprocess only |
| Exposing repo contents of private repos a user has starred but doesn't own | Unintended data access if GitHub returns data | For non-owned repos, GitHub will 404 naturally, but explicitly check ownership before proxying sensitive endpoints like issues/PRs |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| "Starred" and "Forked" as separate toggle filters that can both be active | Shows repos that are both starred and forked — confusing when a user expects OR not AND | Treat starred/forked as mutually exclusive source filters, or use radio-style selection not independent checkboxes |
| Language filter shows all GitHub languages (700+) in a dropdown | Unusable dropdown; users can't find their languages | Derive the language list dynamically from repos in the user's vault — only show languages that appear in their collection |
| No loading state when switching embedded viewer tabs (Issues → Commits) | Blank panel with stale data while fetching | Show a spinner or skeleton immediately on tab switch before data arrives |
| Comparison feature loads all repos into the selector dropdown | 200+ repos in a flat list is hard to scan | Add search/filter to the RepoSelector — already exists in the component; verify it's prominent enough |
| Removing web terminal without redirecting `/terminal` URL | Bookmark or browser history hit returns 404 | Add a redirect from `/terminal` to `/` or `/settings` in `next.config.js` redirects |

---

## "Looks Done But Isn't" Checklist

- [ ] **Dashboard filters:** Filters appear as chips but verify actual repo count changes — the add-filter UI must emit the exact type strings the filtering switch cases handle (`"language"`, `"source"`)
- [ ] **Trending star button:** Button toggles visually but verify GitHub star count actually increments — check the `public_repo` scope is present in the current OAuth token
- [ ] **Terminal removal:** Nav link is gone but verify the `/terminal` URL returns 404 or a redirect (not a blank page from an orphaned route file)
- [ ] **Embedded Issues tab:** Shows a list of issues but verify pagination — repos with >30 issues silently truncate without indication
- [ ] **Embedded Commits tab:** Renders commit list but verify commit author can be null — ghost accounts or bots cause render crashes if not null-checked
- [ ] **Comparison UX improvements:** Changes look polished but verify the share URL still works after any state restructuring
- [ ] **Rate limit handling:** Embedded viewer works in testing but verify behavior when rate limit is low — check for graceful degradation, not blank panels

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Rate limit exhaustion from uncached API calls | MEDIUM | Add in-memory cache map (repoId+path → response+timestamp) to the contents route; 30-minute TTL; no DB changes needed |
| Filter type string mismatch | LOW | Fix the type string in the filter control component; no schema changes |
| Dead terminal references after removal | LOW | Run `grep -r "terminal\|7681" src/` and fix each hit; TypeScript will catch import errors at build time |
| OAuth scope insufficient for star actions | MEDIUM | Add `public_repo` to the scope in `auth.ts` authorization params; users must re-authenticate to get new token |
| Issues/PRs silently 404 for starred external repos | MEDIUM | Implement ownership check in the tab component; link-out to GitHub for non-owned repos instead of API proxy |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Rate limit exhaustion from contents proxy | Embedded GitHub views phase — before adding new tabs | Load 5 repos in sequence and confirm rate limit headers show reasonable consumption |
| OAuth scope for star/fork actions | Trending actions phase — before shipping buttons | Manually star/unstar a repo and confirm GitHub count changes |
| Incomplete terminal removal | Feature removal phase — treat as a 5-step checklist | `grep -r "terminal\|7681" src/` returns zero hits; `/terminal` URL redirects |
| Filter state not wired correctly | Dashboard filters phase — read filtering logic first | Apply each filter type independently; verify repo count changes; verify chip + clear-all UI |
| Issues/PRs 404 on non-owned repos | Embedded GitHub views phase — during tab design | Test Issues tab on own repo vs starred external repo |
| No caching on Issues/PRs/Commits tabs | Embedded GitHub views phase — add before releasing tabs | Switch between tabs rapidly 5 times; verify only 1 fetch per data set |
| Dead filter chip state (stacking duplicates) | Dashboard filters phase — add deduplication to filter state | Click "TypeScript" language filter twice; verify only one chip appears |

---

## Sources

- [GitHub REST API Rate Limits — GitHub Docs](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) (HIGH confidence)
- [Best Practices for Using the REST API — GitHub Docs](https://docs.github.com/rest/guides/best-practices-for-using-the-rest-api) (HIGH confidence)
- [Scopes for OAuth Apps — GitHub Docs](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) (HIGH confidence)
- [How to Think About Security in Next.js — Next.js Blog](https://nextjs.org/blog/security-nextjs-server-components-actions) (HIGH confidence)
- [GitHub API 403 "Resource Not Accessible" community discussion](https://github.com/orgs/community/discussions/178852) (MEDIUM confidence)
- Codebase analysis: `src/components/repos/file-tree.tsx`, `src/components/layout/sidebar.tsx`, `src/app/(dashboard)/dashboard-client.tsx`, `src/app/api/repos/[id]/contents/route.ts`, `src/lib/auth.ts` (HIGH confidence — direct inspection)

---
*Pitfalls research for: RepoVault v1.0 Polishing — embedded GitHub views, dashboard filters, comparison UX, terminal removal*
*Researched: 2026-03-15*
