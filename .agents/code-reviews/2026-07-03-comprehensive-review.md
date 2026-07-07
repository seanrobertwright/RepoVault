# RepoVault — Comprehensive Code Review

**Date:** 2026-07-03
**Scope:** Full codebase (src/, python-agent/, prisma/, config, docker). 7 parallel review agents + test/typecheck runs.
**Context:** Personal, local-only, **single-user** tool (multi-user explicitly out of scope per PROJECT.md). Severity is raw; **Priority** is calibrated to the single-user/local threat model.

## Build health

- **Typecheck:** 1 pre-existing error only — `src/lib/security/__tests__/orchestrator.test.ts:137` (TS2769 filter predicate). Documented in Phase 16/17 deferred-items. App code is clean.
- **Unit tests:** 6 failing / 248 passing. All 6 failures are **test drift** in `src/lib/security/scanners/__tests__` — commit `3a9023f` added a 7th scanner (`skill-audit.ts`) without bumping tests that hardcode "6 local scanners / 9 scan tests." Not a runtime regression; the suite is red.
- **Test hygiene:** vitest writes to the live shared `dev.db` (forces `fileParallelism:false`); non-hermetic and the source of perpetually-dirty `dev.db-wal` in git status.

---

## CRITICAL / HIGH-PRIORITY (fix regardless of single-user)

### 1. Command injection → RCE — `src/lib/security/clone.ts:19`
`execSync(\`git clone ... "${repoUrl}" ...\`)` runs through a shell; double-quotes don't stop `$(...)`. `repoUrl` flows from authenticated `POST /api/security/reports` (only a non-empty check) → orchestrator → clone. The security scanner explicitly ingests **external** repo URLs (`isExternal`), so a crafted URL executes arbitrary commands server-side. **Fix:** `execFile("git", ["clone", ...args, repoUrl, dest])` (no shell) + validate `https://github.com/owner/repo` and reject `-`-leading / non-http schemes. Same `execSync` file also runs `which git` (fine).

### 2. Stored XSS in Actions logs — `src/components/actions/log-viewer.tsx:7,77`
`new AnsiToHtml({...})` omits `escapeXML:true` (defaults false), output injected via `dangerouslySetInnerHTML`. GitHub Actions job logs are attacker-controlled (any browsed repo can echo `<img src=x onerror=...>`); it executes in RepoVault's authenticated origin → session/token theft. No sanitizer on this path (unlike README/wiki). **Fix (one line):** `new AnsiToHtml({ ..., escapeXML: true })`.

### 3. Docker: unauthenticated root shell + wide port exposure — `docker-compose.yml:35-36`, `Dockerfile.agent:59-60`
`ttyd -p 7681 bash` (no credential) published `7681:7681` on 0.0.0.0, plus `1024-1999:1024-1999` (976 host ports), plus the FastAPI agent on `--host 0.0.0.0`. Container holds all provider keys + Claude OAuth creds + the shared db volume. Anyone on the LAN gets a root shell. Only bites if the Docker stack is run (primary dev path is `npm run dev`). **Fix:** bind loopback (`127.0.0.1:7681:7681`), add ttyd auth or drop ttyd from prod compose, don't publish the callback range.

### 4. Python agent: no auth + credentials-write endpoint on 0.0.0.0 — `python-agent/main.py:211`, `Dockerfile.agent:60`
`POST /api/auth/credentials` writes the request body verbatim to `~/.claude/.credentials.json`; no auth/CORS/token on any route; `request.json()` parses regardless of Content-Type (drive-by `text/plain` POST to localhost:8008 works). **Fix:** bind 127.0.0.1, add a shared-secret header dependency on every route, gate/remove the credentials endpoint.

### 5. Committed DB sidecars in a repo with a GitHub remote — `dev.db-wal`, `dev.db-shm`
Both are `git ls-files`-tracked; `.gitignore` covers `dev.db` but not the sidecars. **Verified:** the *currently committed* blobs contain **zero** token matches (a real `gho_`-class token exists only in the untracked working `dev.db`), so this is a **latent** leak vector, not a confirmed spill — WAL pages can capture `Account.access_token` (stored plaintext, schema:17-18) at any checkpoint, and the repo pushes to `github.com/seanrobertwright/RepoVault`. **Fix:** `git rm --cached dev.db-wal dev.db-shm`, add unanchored `dev.db-*` to `.gitignore`, point tests at an isolated DB.

---

## v1.2 FOUNDATION CORRECTNESS (undermines "completed & verified" Phase 16/17 guarantees)

### 6. SQLite cache silently truncates pagination — `src/lib/github-cache.ts:190` *(flagged by 2 independent agents — HIGH)*
`checkSqliteCache` rehydrates entries with hardcoded `hasMore:false, link:null, rateLimitRemaining:-1`. After a process restart, a sync within the 5-min freshness window gets page 1 from SQLite, `streamCommits` stops at 100 commits, `runSync` "completes" with a truncated graph and sets `lastSyncedTipSha` — the staleness gate then suppresses re-fetch until the next push. Also poisons `getRateLimitInfo` (always `-1`) and `estimateCommitCount`. **Fix:** persist `hasMore`/`link`/rate-limit in the `GithubCache` row, or never serve list endpoints from the SQLite tier.

### 7. SYNC-09 token refresh is dead for REST — `src/lib/graph/sync/token.ts:73` + `github-cache.ts:152`
`withGitHubToken` only refreshes on `GitHubUnauthorizedError`, which **only the GraphQL** wrapper throws. A 401 from any REST call (probe/commits/branches/diffs — the bulk) surfaces as generic `GitHubCacheError: 401`, skips refresh, fails the sync — the exact failure the feature exists to prevent. **Fix:** throw `GitHubUnauthorizedError` on REST 401 (or match `GitHubCacheError` w/ status 401). *Also:* `token.ts:28` reads `GITHUB_CLIENT_ID/SECRET` but the app/.env use `GITHUB_ID/SECRET` — refresh throws "not configured" in every standard env.

### 8. SYNC-11 GraphQL bypasses the shared p-queue — `src/lib/graph/sync/enrich-prs.ts:78`
`enrichCommitPRs` calls `cachedGitHubGraphQL` directly, not `queueGraphQL`; `handleGraphQLRateLimit` is never called in production. Up to 2000 sequential PR queries fire while the queue is paused for a REST limit, and GraphQL budget exhaustion hard-fails the sync instead of pausing. **Fix:** route through `queueGraphQL`, call `handleGraphQLRateLimit` after each result.

### 9. Reactive 403/429 handling missing — `src/lib/github-cache.ts:143`
Only *proactive* pause (200 response with `remaining===0`) exists, and only `streamCommits` checks it. A 429/secondary-limit throws `GitHubCacheError` that nothing converts to a pause; `GitHubRateLimitedError`/`isRateLimited` are dead code. Contradicts the stated "429 backoff pauses until reset." **Fix:** catch 429 in `queueFetch`, `pauseUntil(reset)`, re-enqueue.

### 10. Classifier double-spend races — `src/lib/graph/classifier.ts`
- **No single-flight** (`:84`): sync auto-trigger + manual POST run concurrently → same commits submitted twice → ~2× Anthropic spend, inflated cap, double AIUsage rows.
- **Watchdog deletes in-flight rows** (`watchdog.ts:15`): 5-min wall-clock cutoff vs a batch that can be p-queue-paused up to an hour → paid result thrown away (P2025), error-path AIUsage double-counts.
- **Diff `Promise.all` outside try** (`:156`): one 404/403 diff fetch aborts the whole run, strands the batch in `classifying`.
- **`classifyingVersion` never written** (`deterministic.ts:32`): bumping `CLASSIFYING_VERSION` re-pends all reverts/merges forever (never converges).
- **Merge ordering** (`:234`): merges labeled newest-first, so merge-of-merge inherits `chore` instead of trunk type.
- **No fetch timeout** (`batch.ts:33`): a hung Python agent holds a p-queue slot ~300s, cascading into the watchdog race.

### 11. `Commit.sha` global PK → fork/upstream collision — `prisma/schema.prisma:362`
`sha String @id` means a commit belongs to exactly one repo. Syncing a fork after upstream: `INSERT OR IGNORE` silently drops shared-history commits for the second repo; reachability, classification, and layout (all keyed by sha alone) get shared/wrong. **Fix:** composite `(repoId, sha)` PK propagated to CommitParent/Classification/Layout/PullRequestCommit, or reject overlapping-history syncs. *(Lower priority for single-user unless forks are synced.)*

Minor graph: `PullRequest.headSha` set to first-enriched member SHA not `headRefOid` (`enrich-prs.ts:103`); `pauseUntil` ignores a later reset while paused (`queue.ts:52`); `reachableFromNew` passes unbounded `IN` lists (`reachability.ts:65`, 32k-var limit); `persist.ts:39` splices `additions/deletions` without `Number.isFinite` guard (only genuine SQL-injection seam, needs poisoned cache/proxy); lock is adapter-mutex not `BEGIN IMMEDIATE` (`lock.ts:34`, safe single-process only); `releaseSyncLock` in catch can escape as unhandled rejection (`index.ts:258`).

---

## CONCERNS.md (2026-03-15) status

| Item | Status |
|------|--------|
| Unauthenticated `collections/[id]` + `[id]/repos` routes (TODO auth) | **STILL LIVE** — no `auth()`, no ownership filter; middleware skips `/api`. CSRF-able from a drive-by page against localhost. |
| Hardcoded `agent:8008` in scout-ai | **FIXED** — env-driven (`PYTHON_AGENT_URL`); no code literal. |
| Sequential import queries (N+1) | **STILL LIVE** — `import-repos.ts:18` findUnique+update/create per repo (+per-fork call). |
| README image-extraction caching (`thumbnailUrl`) | **FIXED** — `thumbnail/route.ts` caches with a `"none"` sentinel. |
| Rate-limit silent fallback | **STILL LIVE** — `github.ts` search/trending catch 403 → `return []`; UI can't tell empty from limited. |
| `readme-viewer.tsx` XSS (`dangerouslySetInnerHTML`) | **FIXED** — now `ReadmeViewer.tsx`, ReactMarkdown + rehype-sanitize allowlist. |
| scout-chat `JSON.parse(repoResults)` guards | **PARTIALLY LIVE** — `loadSession:217` drops all messages on one bad row; `sendMessage onDone:283` empty catch silently discards the exchange. Not per-row guarded. |
| `Comparison.repoIds` plain JSON string | **STILL LIVE** — no FK/cascade; deleted repos silently shrink comparisons; parse can throw. |
| `ChatMessage` (sessionId, createdAt) index | **STILL LIVE** — no index; every chat query full-scans. |

---

## Other notable findings

**Auth/API (single-user → mostly low priority, but CSRF is real):** `Repo.githubId` globally `@unique` not per-user → cross-user overwrite in `import-repos.ts:19` / `chat/save-repo:24` / `repos/import:62` (theoretical for single-user). Several IDOR reads (`repos/[id]/collections` GET, star/fork) lack userId scoping. Unguarded `request.json()` in stream routes → 500 not 400. `repos/[id]/contents:38` interpolates unencoded `path` into the GitHub URL (path-traversal to other API endpoints under the user's token). `github/status`, `github/analytics` fan out unbounded/uncapped. Missing indexes: `Repo/ChatSession/Comparison @@index([userId])`, `SecurityReport @@index([userId,createdAt])`.

**Token exposure:** `auth.ts:64` puts the raw GitHub access token (repo+workflow write scopes) on the client-visible session — reachable by any client script/extension/XSS. Keep it server-side.

**Config/hygiene:** `AI_ENCRYPTION_KEY` used in code but missing from `.env.example` + app compose env (hard runtime failure on AI settings). `scripts/apply-migration-17-01.mjs` references a wrong migration dirname + fake checksum → schema/history drift (delete it; reconcile with `prisma migrate resolve`). No security headers in `next.config.ts` (no CSP/frame-ancestors). `.dockerignore` missing `*.db*` (real DB copied into build layers). `Dockerfile.app:21` redundant `npm install` after `npm ci` (non-reproducible). `eslint.config.mjs:14` downgrades `react-hooks/rules-of-hooks` to warn (masks runtime bugs). `validate` script hardcodes `bun`. Stray committed files: `package.json.tmp.*`, `python-agent/run.py.tmp.*`, `.test_node.txt`, `debug-thumbnail.ts`, `test-claude.ts`, `claude_help.txt`, `dragndrop.md`, etc. Unused heavy deps: `remotion`, `@remotion/cli`, `shadcn`. Port default mismatch: run.py 8010 vs docker 8008 vs two different Next.js fallbacks.

**Python agent:** no `communicate()` timeouts (hang → wedged CLI procs); classifier response SHAs never reconciled against request (silent partial-batch, permanent cache miss); no batch-size/field-length caps on `ClassifyRequest`; `gemini_chat` timeout leaks the subprocess + argv injection via unvalidated `model`; `/api/auth/status` does a billable LLM call per poll; `_keep_login_alive` task created without a saved reference (GC risk); commit messages injected into classifier prompt undelimited (prompt injection, bounded by shape validation).

**Silent failures:** cosine similarity → NaN on zero/mismatched vectors (`embeddings.ts:14`); codex token-expiry buffer has wrong sign (`codex-cli.ts:76`, uses expired token 60s past expiry); user-vault follow/unfollow GitHub failures swallowed (success returned).

---

*Full agent transcripts available on request. Provider-ToS assessment in separate section.*
