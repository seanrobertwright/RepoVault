# Architecture

**Analysis Date:** 2026-03-15

## Pattern Overview

**Overall:** Next.js full-stack MVC with API routes, layered separation of concerns, client-server data flow with client-side session management.

**Key Characteristics:**
- Monolithic Next.js application with App Router (React 19)
- Strict authentication boundary enforcing middleware-level protection
- Database-driven state with Prisma ORM and LibSQL (SQLite)
- Separation into API layer (server-side), service layer (business logic), and UI layer (React components)
- External integrations: GitHub OAuth, GitHub API, Python AI Agent

## Layers

**Presentation Layer:**
- Purpose: React components rendering UI, client-side interactivity
- Location: `src/components/`
- Contains: UI components organized by domain (auth, repos, collections, dashboard, compare, scout, tags, github-viewer)
- Depends on: API routes, session provider, client hooks
- Used by: App Router pages in `src/app/(dashboard)/`

**Page/Route Layer:**
- Purpose: Next.js App Router pages and layouts handling URL routing and composition
- Location: `src/app/(dashboard)/` (protected routes), `src/app/login/` (public), `src/app/api/` (API endpoints)
- Contains: Page components (`page.tsx`), layout components (`layout.tsx`), API route handlers (`route.ts`)
- Depends on: Middleware authentication, service layer, Prisma ORM
- Used by: Next.js router

**API/Route Handler Layer:**
- Purpose: REST API endpoints for data operations (GET, POST, PATCH, DELETE)
- Location: `src/app/api/` (organized by resource: repos, collections, tags, chat, compare, import, trending, settings, auth)
- Contains: Route handlers that validate requests, enforce auth, delegate to Prisma or external services
- Depends on: `requireAuth()` or `auth()` from `src/lib/auth.ts`, Prisma client, GitHub API
- Used by: Frontend components via fetch, external systems

**Service/Business Logic Layer:**
- Purpose: Encapsulated business logic and integration with external APIs
- Location: `src/lib/` (github.ts, scout-ai.ts, auth.ts, prisma.ts)
- Contains: GitHub API wrapper (fetchStarredRepos, searchGitHubRepos, fetchRepoReleases), AI Scout recommendation engine (buildSearchQueries, generateScoutResponse), authentication handlers
- Depends on: GitHub API, Python AI Agent, Prisma client
- Used by: API route handlers

**Data Access Layer:**
- Purpose: Database connection and ORM operations
- Location: `src/lib/prisma.ts`
- Contains: Prisma client singleton with LibSQL adapter
- Depends on: DATABASE_URL env var, Prisma schema in `prisma/schema.prisma`
- Used by: All API routes and service layer functions

## Data Flow

**User Authentication Flow:**
1. User navigates to `/login` (public route in `src/app/login/page.tsx`)
2. Clicks "Login with GitHub" button from `src/components/auth/login-button.tsx`
3. NextAuth OAuth flow configured in `src/lib/auth.ts` with GitHub provider
4. GitHub redirects to `/api/auth/[...nextauth]/route.ts`
5. NextAuth creates Account + Session records in database via Prisma adapter
6. `createUser` event hook in auth.ts extracts and stores `githubId` on User
7. Session callback enriches session object with GitHub access token from Account table
8. User redirected to `/dashboard`, middleware checks for session cookie and allows access
9. Page component retrieves session via `auth()` hook and renders protected content

**Repository Import Flow:**
1. User clicks "Import from GitHub" in `src/components/dashboard/import-button.tsx`
2. Frontend POST to `/api/repos/import/route.ts`
3. Endpoint calls `requireAuth()` to validate session + get accessToken
4. Service layer calls `fetchStarredRepos()` and `fetchForkedRepos()` from `src/lib/github.ts`
5. GitHub API functions make authenticated requests to `api.github.com` with user's access token
6. Responses parsed and normalized to `NormalizedRepo[]` format
7. Deduplicate by githubId, mark source ("star" vs "fork")
8. Upsert into Repo table, creating new records or updating existing ones
9. Return import summary (imported, updated, total counts)

**Scout (AI Recommendations) Flow:**
1. User submits message in `src/app/(dashboard)/scout/page.tsx`
2. Frontend POST to `/api/chat/route.ts` creates ChatSession
3. User message POST to `/api/chat/[sessionId]/messages/route.ts`
4. Endpoint calls `buildSearchQueries()` from `src/lib/scout-ai.ts` to extract tech keywords
5. Calls `searchGitHubRepos()` in parallel for each query, collecting candidates
6. Calls `generateScoutResponse()` which attempts Python AI Agent at `http://agent:8008/api/recommendations`
7. If agent available: passes user message and trending repos to AI, receives scored recommendations
8. If agent unavailable: falls back to keyword-scoring algorithm in `generateFallbackResponse()`
9. Response stored in ChatMessage.repoResults as JSON
10. Frontend renders suggestions with relevance scores and reasons

**Repository Details Flow:**
1. User clicks repo card in dashboard grid
2. Navigation to `/dashboard/repos/[id]` route
3. Page component fetches `/api/repos/[id]` with repo ID in query
4. Endpoint validates auth, retrieves repo + related repoTags and repoCollections
5. UI renders repo details, tags, collections, notes editor
6. User can PATCH notes via `/api/repos/[id]` endpoint
7. GitHub viewer components fetch additional data: README image via `fetchRepoReadmeImage()`, releases via `fetchRepoReleases()`

**State Management:**
- **Session state:** NextAuth + Prisma adapter stores in database, retrieved via `auth()` hook on server-side pages
- **Route params:** URL params for IDs, query params for filters (search, language, source, page, limit)
- **Form state:** Local React state in components (modals, input fields)
- **Server-side state:** None persisted at request level beyond session
- **Database state:** Prisma queries serve as source of truth for repos, collections, tags, chats

## Key Abstractions

**NormalizedRepo:**
- Purpose: Standardize GitHub API repo objects to app format
- Examples: `src/lib/github.ts`, functions return `Promise<NormalizedRepo[]>`
- Pattern: Transform external API response to internal domain model, used for upserting to database

**ScoutResponse:**
- Purpose: Encapsulate AI recommendation output with metadata
- Examples: `src/lib/scout-ai.ts` returns `RepoSuggestion[]` with repo data, reason, relevanceScore, features
- Pattern: Wrapper object allowing multiple recommendation strategies (Python agent vs fallback)

**SessionWithToken:**
- Purpose: Extend NextAuth session with GitHub access token
- Examples: `src/lib/auth.ts` interface and session callback
- Pattern: Custom session shape allowing access token injection for GitHub API calls

**RepoTag/RepoCollection Many-to-Many:**
- Purpose: Associate repos with user-created tags and collections
- Examples: Prisma models in `prisma/schema.prisma`
- Pattern: Junction tables (RepoTag, RepoCollection) enabling flexible tagging and grouping

## Entry Points

**Root Layout:**
- Location: `src/app/layout.tsx`
- Triggers: Every page load
- Responsibilities: Setup HTML structure, load fonts, apply CSS, wrap in AuthSessionProvider context

**Dashboard Layout:**
- Location: `src/app/(dashboard)/layout.tsx`
- Triggers: All `/dashboard/*` routes
- Responsibilities: Render AppShell with Sidebar navigation + main content area

**Auth Middleware:**
- Location: `src/middleware.ts`
- Triggers: All requests matching `/dashboard/:path*`
- Responsibilities: Check for session token cookie, redirect to `/login` if missing

**Login Page:**
- Location: `src/app/login/page.tsx`
- Triggers: User navigates to `/login` or redirected by middleware
- Responsibilities: Check for existing session (redirect to dashboard if authenticated), render GitHub login button

**API Routes - Repos:**
- Location: `src/app/api/repos/route.ts`, `src/app/api/repos/[id]/route.ts`, `src/app/api/repos/import/route.ts`
- Triggers: Frontend fetch calls
- Responsibilities: List repos with filtering/search, get repo details, import from GitHub, update repo notes

**API Routes - Chat/Scout:**
- Location: `src/app/api/chat/route.ts`, `src/app/api/chat/[sessionId]/messages/route.ts`, `src/app/api/chat/save-repo/route.ts`
- Triggers: Scout page interactions
- Responsibilities: Create/list chat sessions, save chat messages with AI recommendations, save recommended repos to user collection

## Error Handling

**Strategy:** Fail-safe with fallback mechanisms, try-catch with console logging + JSON error responses.

**Patterns:**

**API Route Pattern:**
```typescript
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // business logic
    return NextResponse.json(data);
  } catch (error) {
    console.error("GET /api/... error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
```

**GitHub API Error Handling:**
Custom `GitHubApiError` class in `src/lib/github.ts` captures status code and rate-limit reset timestamp. Functions check for 404 (not found) vs 403 (rate-limited) and handle differently. Rate limits logged as warnings.

**Scout Fallback:**
If Python AI Agent at `http://agent:8008/api/recommendations` times out or errors, `generateScoutResponse()` catches exception and returns `generateFallbackResponse()` with keyword-scoring fallback (see `src/lib/scout-ai.ts` lines 137-141).

**Field Validation:**
API endpoints validate incoming JSON and only allow mutation of whitelisted fields. Example: PATCH `/api/repos/[id]` only allows `notes` field update (see `src/app/api/repos/[id]/route.ts` lines 61-68).

## Cross-Cutting Concerns

**Logging:**
- Console.error() in catch blocks at API route level
- Pattern: "GET /api/repos error:", error
- No structured logging library; all logs go to stdout

**Validation:**
- Auth validation: `requireAuth()` throws 401 Response if session missing (used in POST endpoints)
- `auth()` returns session or null (used in GET endpoints for optional check)
- Field whitelisting on PATCH/PUT operations
- No schema validation library (Zod, Joi); manual checks

**Authentication:**
- NextAuth v5 database session strategy with Prisma adapter
- GitHub OAuth provider with `read:user repo` scopes
- Access token extracted from Account table and attached to session
- All protected routes checked by middleware or route handlers

**Rate Limiting:**
- GitHub API rate limits handled explicitly in `src/lib/github.ts`
- Returns 403 with reset timestamp in error message
- No built-in rate limiting on application endpoints

---

*Architecture analysis: 2026-03-15*
