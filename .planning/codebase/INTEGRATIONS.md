# External Integrations

**Analysis Date:** 2026-03-15

## APIs & External Services

**GitHub API:**
- Primary service for repository data, search, and user profile information
  - SDK/Client: Native `fetch` with custom wrapper in `src/lib/github.ts`
  - Auth: GitHub OAuth token stored in NextAuth Account model
  - Endpoints used:
    - `/user/starred` - Fetch user's starred repositories
    - `/user/repos?type=forks` - Fetch user's forked repositories
    - `/repos/{owner}/{repo}/releases/latest` - Fetch latest release info
    - `/repos/{owner}/{repo}/readme` - Fetch and parse README for thumbnail images
    - `/search/repositories` - Search and trending repositories
    - `/repos/{owner}/{repo}/contents/{path}` - Fetch repository file contents
    - `/repos/{owner}/{repo}/forks` - Create fork of repository

**Python AI Agent (Internal):**
- Service running on `localhost:8008` or `agent:8008` (Docker)
- Provides intelligent repository recommendations using Claude/LLM
- Endpoint: `POST http://agent:8008/api/recommendations`
- Input: User interests and trending repositories
- Output: Ranked recommendations with reasoning
- Implementation: `src/lib/scout-ai.ts` with fallback to keyword matching if unavailable
- Timeout: 120 seconds

## Data Storage

**Databases:**
- SQLite (primary)
  - Connection: Via `DATABASE_URL` environment variable (file path or libSQL connection string)
  - Client: Prisma ORM v7.4.1
  - Adapter: @prisma/adapter-libsql
  - Schema: `prisma/schema.prisma`
  - Models: User, Account, Session, Repo, Tag, RepoTag, Collection, RepoCollection, ChatSession, ChatMessage, Comparison, VerificationToken

**File Storage:**
- Local filesystem only - No cloud storage service configured
- Database file stored in volume at `/app/data/dev.db` (Docker) or configurable path via DATABASE_URL

**Caching:**
- None detected - No Redis or caching layer implemented

## Authentication & Identity

**Auth Provider:**
- GitHub OAuth via NextAuth.js 5.0.0-beta.30
- Implementation: `src/lib/auth.ts`
- Scope: `read:user repo` - Allows reading user profile and repository access
- Session strategy: Database-backed (stored in Prisma)
- Session callback enriches session with GitHub access token for API calls
- User event handler stores GitHub ID (providerAccountId) for future reference
- Sign-in page: `/login`

**Session Model:**
```
User -> Account (OAuth provider details, access/refresh tokens)
     -> Session (NextAuth session tokens)
```

## Monitoring & Observability

**Error Tracking:**
- None detected - No Sentry, Rollbar, or similar service

**Logs:**
- Console logging only (`console.error`, `console.warn`)
- Key logging locations:
  - `src/lib/github.ts` - Rate limit warnings on 403 errors
  - `src/lib/scout-ai.ts` - Python agent availability warnings
  - API routes - Request errors logged to console
  - No structured logging or log aggregation service

## CI/CD & Deployment

**Hosting:**
- Not explicitly configured in codebase
- Built for containerized deployment (Docker/Docker Compose)
- Standalone Next.js output mode in `next.config.ts`

**CI Pipeline:**
- None detected - No GitHub Actions, GitLab CI, or similar workflow files

**Docker:**
- Multi-container setup with `docker-compose.yml`
- Services:
  - `app` - Next.js application (port 6809)
  - `agent` - Python AI service (ports 8008, 7681)
- Shared volumes: `db_data`, `claude_data`

## Environment Configuration

**Required env vars:**
- `DATABASE_URL` - Database connection string (file path or libSQL URL)
- `GITHUB_ID` - GitHub OAuth app client ID
- `GITHUB_SECRET` - GitHub OAuth app client secret
- `NEXTAUTH_SECRET` - Session encryption key (cryptographically random string)
- `NEXTAUTH_URL` - Application base URL for OAuth callback (e.g., `http://localhost:6809`)
- `AUTH_TRUST_HOST` - Trust X-Forwarded-Host header (set to `true` in docker-compose)
- `PYTHONUNBUFFERED=1` - For agent container (unbuffered Python output)

**Secrets location:**
- Environment variables in `.env` file (local) or Docker Compose `.env` file
- Secrets should NOT be committed to git
- Docker Compose reads from environment at runtime

## Webhooks & Callbacks

**Incoming:**
- GitHub OAuth callback: `/api/auth/callback/github`
  - Handled by NextAuth (`src/app/api/auth/[...nextauth]/route.ts`)

**Outgoing:**
- Python AI Agent recommendations: POST to `http://agent:8008/api/recommendations`
  - Called from: `src/lib/scout-ai.ts`
- GitHub fork requests: POST to `https://api.github.com/repos/{owner}/{repo}/forks`
  - Called from: `src/app/api/repos/[id]/fork/route.ts`

## Rate Limiting & Quotas

**GitHub API:**
- Rate limits enforced by GitHub API
- Current requests handled: starred repos, forks, releases, search, content access
- Error handling: Custom `GitHubApiError` class with rate limit reset timestamp
- Fallback: If rate limit hit, Scout search returns empty results instead of failing
- Rate limit headers tracked: `x-ratelimit-remaining`, `x-ratelimit-reset`

## API Integration Points

**Inbound APIs:**
- `src/app/api/repos/route.ts` - List user's repos
- `src/app/api/repos/import/route.ts` - Import starred and forked repos from GitHub
- `src/app/api/import/stars/route.ts` - Sync starred repositories
- `src/app/api/import/forks/route.ts` - Sync forked repositories
- `src/app/api/import/releases/route.ts` - Fetch release info for repos
- `src/app/api/repos/[id]/contents/route.ts` - Fetch file contents from GitHub
- `src/app/api/repos/[id]/fork/route.ts` - Create fork via GitHub API
- `src/app/api/repos/[id]/github-info/route.ts` - Fetch GitHub metadata
- `src/app/api/chat/[sessionId]/messages/route.ts` - Chat message endpoints
- Collection and comparison endpoints in `src/app/api/collections/` and `src/app/api/compare/`

---

*Integration audit: 2026-03-15*
