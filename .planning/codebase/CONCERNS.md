# Codebase Concerns

**Analysis Date:** 2026-03-15

## Tech Debt

**Incomplete Authentication Checks:**
- Issue: Multiple API routes contain `// TODO: auth check` comments, indicating missing authentication validation
- Files:
  - `src/app/api/collections/[id]/route.ts` (lines 9, 57, 96)
  - `src/app/api/collections/[id]/repos/route.ts` (lines 9, 63)
- Impact: Unauthenticated users can read, update, and delete collections/repos via these endpoints, bypassing security
- Fix approach: Apply `requireAuth()` function from `src/lib/auth.ts` at the start of each handler, or import and use `auth()` with explicit null checks like in `src/app/api/collections/route.ts`

**Inconsistent Error Handling Pattern:**
- Issue: Generic `catch(error) { console.error(...); return 500 }` blocks throughout API routes without differentiating error types or logging detail
- Files: All API routes in `src/app/api/**/*.ts` (50+ endpoints)
- Impact: Errors from validation failures, database constraint violations, and external API failures are all logged the same way; makes debugging production issues difficult
- Fix approach: Create centralized error handler middleware or utility function that categorizes errors (ValidationError, NotFoundError, GithubApiError, etc.) and logs accordingly

**Type Safety Issues:**
- Issue: 1,608 instances of `any` types, missing type narrowing, and `(session as SessionWithToken | null)` casts without proper null checks
- Files:
  - `src/lib/scout-ai.ts` (line 187: `.map((rec: any)`, missing proper type for recommendation)
  - `src/components/scout/scout-chat.tsx` (lines 133, 223: `data.messages.map((m: any)`, `catch (err: any)`)
  - `src/app/api/chat/[sessionId]/messages/route.ts` (line 84: `const allRepos = new Map<number, any>()`)
- Impact: Silent failures at runtime; refactoring becomes risky; type checking provides no protection
- Fix approach: Replace all `any` with proper interfaces/types; use discriminated unions for response types; leverage TypeScript's `satisfies` operator for safer type narrowing

**Unvalidated JSON Parsing:**
- Issue: `JSON.parse()` without try-catch guards or validation schemas for critical data
- Files:
  - `src/app/api/compare/route.ts` (line 22: `JSON.parse(c.repoIds)`)
  - `src/app/(dashboard)/compare/page.tsx` (line 93: `JSON.parse(c.repoIds)`)
  - `src/components/scout/scout-chat.tsx` (lines 137, 215: parsing `repoResults`)
- Impact: Malformed data from database can crash the application; comparison feature silently fails if JSON is corrupted
- Fix approach: Validate parsed JSON against schema (use Zod or similar); wrap parsing in try-catch with fallback values

**Hardcoded Service URLs:**
- Issue: Python AI Agent endpoint hardcoded as `http://agent:8008/api/recommendations`
- Files: `src/lib/scout-ai.ts` (line 155)
- Impact: Cannot change deployment environments without code changes; Docker hostname dependency makes local development painful
- Fix approach: Move to environment variables (`PYTHON_AGENT_URL`); add fallback to localhost for dev; add feature flag to disable agent when unavailable

---

## Known Bugs

**Stale Repository Metrics:**
- Symptoms: Comparison dashboard shows outdated star/fork counts from weeks ago; misleading when deciding between projects
- Files: `src/lib/github.ts` (lines 148-165), `src/app/api/repos/import/route.ts` (upsert logic), `prisma/schema.prisma` (Repo model lacks `metricsUpdatedAt`)
- Trigger: Any comparison initiated after repository metrics have not been refreshed (no auto-refresh exists)
- Workaround: None; user must manually trigger import sync via "Import repos" button to update metrics
- Fix: Add `metricsUpdatedAt` field to Repo model; check freshness before rendering comparisons; fetch live data if stale; display "Last updated X ago" badge

**Inaccurate Activity Metrics:**
- Symptoms: "Last Activity" shown based on `pushed_at` field, which updates on tag pushes and bot activity, not actual commits
- Files: `src/lib/github.ts` (line 163), `prisma/schema.prisma` (line 78: `lastActivityAt DateTime?`)
- Trigger: Any comparison or repo detail view that shows activity timeline
- Workaround: None; metric is fundamentally flawed
- Fix: Fetch from `GET /repos/{owner}/{repo}/commits` API endpoint for actual last commit date; or use `GET /repos/{owner}/{repo}/stats/commit_activity` for meaningful activity graphs; rename field to `lastPushedAt` if keeping current behavior

**Missing Comparison Metrics:**
- Symptoms: Comparison dashboard cannot display meaningful metrics like contributor count, commit frequency, license, or repository size
- Files: `prisma/schema.prisma` (Repo model, lines 62-89)
- Trigger: Any feature requiring these metrics (chart comparison not yet fully implemented)
- Workaround: None
- Fix: Add fields: `license String?`, `sizeKb Int?`, `watchersCount Int?`, `topics String?` (JSON array); fetch these from GitHub API during import; create `fetchRepoComparisonMetrics()` function for on-demand metrics

---

## Security Considerations

**Unauthenticated API Endpoints:**
- Risk: Collection and some comparison endpoints lack authentication, allowing unauthorized data manipulation
- Files: `src/app/api/collections/[id]/route.ts` (GET, PATCH, DELETE without auth), `src/app/api/collections/[id]/repos/route.ts`
- Current mitigation: None; TODO comments indicate awareness but not implemented
- Recommendations:
  - Add `requireAuth()` call at start of all handlers
  - Verify userId ownership before returning/modifying data (pattern already used in `src/app/api/repos/[id]/route.ts`)
  - Add integration tests verifying auth is enforced

**HTML Injection via Markdown Rendering:**
- Risk: README content fetched from GitHub and rendered with `dangerouslySetInnerHTML`; could display malicious content from compromised repos
- Files: `src/components/repos/readme-viewer.tsx` (line 195: `dangerouslySetInnerHTML={{ __html: renderedHtml }}`)
- Current mitigation: Uses `rehype-sanitize` plugin, but React component still uses `dangerouslySetInnerHTML`
- Recommendations:
  - Verify `rehype-sanitize` is properly configured with strict whitelist
  - Add Content Security Policy header to prevent inline scripts
  - Consider rendering as React components instead of HTML string
  - Add unit tests for sanitization with known XSS payloads

**GitHub Token Exposure:**
- Risk: Access tokens stored in database Account table, displayed in session; potential for token leakage if database is compromised
- Files: `src/lib/auth.ts` (line 43: `(session as SessionWithToken).accessToken = account.access_token`)
- Current mitigation: NextAuth adapter stores in database; tokens only used server-side
- Recommendations:
  - Consider token rotation strategy if available in GitHub API
  - Ensure database backups are encrypted at rest
  - Add token scope narrowing (currently `read:user repo` — evaluate if `repo` scope is necessary for all features)
  - Implement token audit logging

**Unvalidated Search Query to GitHub:**
- Risk: User-supplied search terms passed directly to GitHub API; no rate limit protection on client side
- Files: `src/lib/scout-ai.ts` (line 320: `searchGitHubRepos(token, query, limit)`)
- Current mitigation: Query length not validated; 120-second timeout on Python agent call
- Recommendations:
  - Add query string length limit (e.g., max 500 chars)
  - Implement per-user rate limiting (track search requests per hour)
  - Add CSRF tokens to message endpoint
  - Monitor for abuse patterns (rapid repeated searches)

---

## Performance Bottlenecks

**N+1 Query Problem in Comparison Listing:**
- Problem: `src/app/api/compare/route.ts` (lines 20-35) iterates through comparisons and makes individual database queries per comparison
- Files: `src/app/api/compare/route.ts` (line 23: `prisma.repo.findMany()` inside map)
- Cause: Fetches comparison list, then for each, queries repos separately; could be 1 + N queries for N comparisons
- Improvement path: Use single `findMany` with IN clause for all repoIds combined, then group in memory; or use Prisma `include` for nested data

**Pagination Without Sorting Consistency:**
- Problem: `src/app/api/repos/route.ts` sorts by `stargazersCount DESC` but does not include stable secondary sort; pagination offset-based without cursor
- Files: `src/app/api/repos/route.ts` (line 65: `orderBy: { stargazersCount: "desc" }`)
- Cause: If repos are added/removed between paginated requests, user may see duplicates or missed items
- Improvement path: Add secondary sort by `id DESC`; or migrate to cursor-based pagination using `skip` with `id` cursor

**Unbounded Query History in Chat:**
- Problem: `src/app/api/chat/[sessionId]/messages/route.ts` (line 69) takes only 20 messages but loads full ChatMessage records with content
- Files: `src/app/api/chat/[sessionId]/messages/route.ts` (line 69: `findMany` with `take: 20`)
- Cause: If message content is large (full repo search results stored), memory usage grows; no index on `sessionId, createdAt`
- Improvement path: Add database index on `(sessionId, createdAt)`; truncate history after 50 messages; compress old message content

**Image URL Extraction on Every Readme Fetch:**
- Problem: `src/lib/github.ts` (lines 226-284) fetches and decodes README for every repo detail view; regex processing on large content
- Files: `src/lib/github.ts` (line 234-242: full base64 decode, regex match)
- Cause: No caching; large READMEs (10MB+) processed synchronously
- Improvement path: Cache thumbnail URLs in `Repo.thumbnailUrl` field after first fetch; set TTL to 7 days

**Sequential GitHub API Calls in Import:**
- Problem: `src/app/api/repos/import/route.ts` (lines 50-56) calls `findUnique` + `upsert` per repo instead of batch operations
- Files: `src/app/api/repos/import/route.ts` (line 51: `findUnique` in loop)
- Cause: For 200 starred repos, makes 200+ database queries
- Improvement path: Use Prisma `createMany` with `skipDuplicates` or batch upsert pattern; or use raw SQL `INSERT ... ON CONFLICT`

---

## Fragile Areas

**Scout AI Chat Message Serialization:**
- Files: `src/app/api/chat/[sessionId]/messages/route.ts` (line 120-130), `src/components/scout/scout-chat.tsx` (line 137)
- Why fragile: `repoResults` stored as JSON string in database; if schema changes (e.g., new field in RepoSuggestion), old messages fail to parse
- Safe modification:
  - Add `repoResultsVersion: 1` field to track schema version
  - Migrate stored JSON on read with versioned deserializer
  - Add test fixtures for old message formats
- Test coverage: No tests for malformed repoResults JSON; component crashes silently if parsing fails

**Comparison Repo ID Storage:**
- Files: `prisma/schema.prisma` (line 163: `repoIds String`), `src/app/api/compare/route.ts` (line 67)
- Why fragile: Stores repo IDs as JSON string without foreign key constraints; if repos are deleted, comparison still references them but queries fail
- Safe modification:
  - Create `ComparisonRepo` junction table with proper foreign keys and `onDelete: Cascade`
  - Migrate existing data with data migration script
  - Add constraint to prevent comparing deleted repos
- Test coverage: No tests for what happens when a repo in comparison is deleted

**GitHub API Rate Limit Fallback:**
- Files: `src/lib/scout-ai.ts` (lines 136-141), `src/lib/github.ts` (lines 99-110)
- Why fragile: Rate limit errors silently trigger fallback keyword matching; user doesn't know results are degraded
- Safe modification:
  - Add explicit `RateLimitedError` class; propagate to UI
  - Show warning banner: "Using local search due to GitHub API limits"
  - Return `X-RateLimit-*` headers to client so it can implement client-side backoff
- Test coverage: No tests for rate limit scenarios

---

## Scaling Limits

**Current capacity:**
- SQLite database limited to single-writer (no concurrent writes)
- Repository import processes 200+ repos sequentially (GitHub API rate limits: 60 req/min for unauthed, 5000 req/hr for authed)
- Chat search performs up to 5 queries per user message (15 repos × 5 = 75 potential GitHub API calls per chat turn)

**Limit:** System will degrade at ~100 concurrent users or when repo collection exceeds 10,000 repos per user

**Scaling path:**
- Migrate from SQLite to PostgreSQL for concurrent write support
- Implement background job queue (Bull/Redis) for async repo imports and metric refreshes
- Add GitHub API request pooling and rate limit coordination across users
- Cache trending repo list (refresh hourly, not per-request)
- Implement soft-delete for collections/repos to avoid foreign key cascades

---

## Dependencies at Risk

**Next.js 16.1.6:**
- Risk: Major version; may have breaking changes in RC/beta releases
- Impact: Current version is stable but watch for security patches; no LTS guarantee
- Migration plan: Monitor releases; upgrade every 2-3 releases or when security updates available

**NextAuth 5.0.0-beta.30:**
- Risk: Still in beta; breaking API changes possible before 5.0 stable release
- Impact: If NextAuth v5 GA introduces breaking changes, session handling will need refactor
- Migration plan: Plan for v5 stable migration; track beta changelog closely; keep version locked in package.json

**Prisma 7.4.1 + LibSQL Adapter:**
- Risk: Adapter is relatively new; may have edge cases with concurrent operations
- Impact: Data corruption risk if adapter has bugs with upsert/transaction logic
- Migration plan: Test thoroughly with production-like load; consider PostgreSQL migration if stability issues appear

**Python Agent Service (localhost:8008):**
- Risk: External dependency that is optional but integrated deeply; no monitoring or health check
- Impact: If Python service crashes, Scout chat falls back to keyword matching silently
- Migration plan: Add health check endpoint; implement graceful degradation UI; add logging when fallback activates

---

## Missing Critical Features

**Feature gap: Authorization Enforcement**
- Problem: No userId verification on collection/comparison write operations; assumes auth middleware covers all cases
- Blocks: Secure multi-user deployment; production readiness
- Recommended approach: Add ownership check to every mutation; write authorization tests

**Feature gap: Data Validation Layer**
- Problem: Request bodies not validated against schema; relies on implicit TypeScript types
- Blocks: Input sanitization; comprehensive error messages; API contract clarity
- Recommended approach: Use Zod or io-ts to define request/response schemas; validate at route handler entry

**Feature gap: Background Jobs**
- Problem: Metric refresh and repo import run synchronously; no way to bulk-sync all repos
- Blocks: Large user bases; efficient metric updates; scheduled tasks
- Recommended approach: Implement job queue (Bull/Redis or AWS SQS); async import scheduling

---

## Test Coverage Gaps

**Untested area: Authentication and Authorization**
- What's not tested: Endpoint access control; userId ownership verification; session invalidation
- Files: All API routes in `src/app/api/**/*.ts`
- Risk: Authentication bypass vulnerabilities deployed unnoticed; already manifested in missing auth checks
- Priority: Critical

**Untested area: JSON Parsing Error Handling**
- What's not tested: Malformed `repoIds` string in Comparison; corrupted `repoResults` in ChatMessage
- Files: `src/app/api/compare/route.ts`, `src/components/scout/scout-chat.tsx`
- Risk: Silent failures; crashes when database contains malformed data
- Priority: High

**Untested area: GitHub API Error Scenarios**
- What's not tested: Rate limit (403 with x-ratelimit-remaining:0); server errors (500+); network timeouts
- Files: `src/lib/github.ts`, `src/app/api/chat/[sessionId]/messages/route.ts`
- Risk: Users see generic error messages; rate limit behavior untested
- Priority: High

**Untested area: Comparison Feature End-to-End**
- What's not tested: Saving comparison; loading comparison; deleting comparison; deleting repo in comparison
- Files: `src/app/(dashboard)/compare/page.tsx`, `src/app/api/compare/**`
- Risk: Broken comparison feature shipped; data corruption from repo deletion
- Priority: Medium

**Untested area: Scout Chat Recommendations Quality**
- What's not tested: Keyword matching fallback; Python agent response parsing; repo suggestion deduplication
- Files: `src/lib/scout-ai.ts`, `src/app/api/chat/[sessionId]/messages/route.ts`
- Risk: Misleading recommendations; crashed chat on malformed agent response
- Priority: Medium

---

*Concerns audit: 2026-03-15*
