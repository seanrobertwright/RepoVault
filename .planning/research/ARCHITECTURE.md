# Architecture Research — GitGowen v0.1 in RepoVault

**Domain:** Integration architecture for a canvas-rendered commit graph feature inside an existing Next.js 15 + Prisma/SQLite + NextAuth + Python-agent app
**Researched:** 2026-04-18
**Confidence:** HIGH (integration targets verified against existing RepoVault files; external tech verified via Pixi/React docs, GitHub GraphQL docs, Octokit plugin docs)

> **Note:** This file replaces the v1.1 "unified file viewer" architecture research. That research is preserved in git history under the v1.1 milestone. This file covers GitGowen v0.1 (v1.2 milestone).

---

## 1. System Overview

GitGowen v0.1 is an **additive layer** on RepoVault — no existing modules are replaced. It introduces a new **persistent Git history cache** in Prisma, a **background sync orchestrator** invoked on-demand by route handlers, a **renderer** that consumes that cache, and a **classifier bridge** into the existing Python agent.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  PRESENTATION — Next.js App Router (src/app)                            │
│                                                                          │
│  (viewer)/[owner]/[repo]/graph/page.tsx  ← NEW, Server Component        │
│              │  (loads DB rows via Prisma, hands JSON to client)         │
│              ▼                                                           │
│     ┌────────────────────────────────────┐                               │
│     │  <CommitGraph> 'use client'        │ ← NEW, Pixi.js canvas        │
│     │  ├─ useLayout() (pure TS engine)   │                               │
│     │  ├─ <PixiStage>  (@pixi/react)     │                               │
│     │  ├─ <Viewport>   (pan/zoom)        │                               │
│     │  └─ useGraphSync() (react-query)   │ ──triggers POST /api/sync──┐ │
│     └────────────────────────────────────┘                            │ │
└───────────────────────────────────────────────────────────────────────┼─┘
                                                                        │
┌───────────────────────────────────────────────────────────────────────┼─┐
│  ROUTE HANDLERS — src/app/api                                         │ │
│                                                                       ▼ │
│  GET  /api/repos/[owner]/[name]/graph   ← reads Prisma, returns JSON   │
│  POST /api/sync/repo/[owner]/[name]     ← triggers sync orchestrator   │
│  GET  /api/sync/repo/[owner]/[name]/status ← polls progress            │
└──────────────┬──────────────────────────────────────────────────────────┘
               │
┌──────────────▼──────────────────────────────────────────────────────────┐
│  SYNC ORCHESTRATOR — src/lib/graph/sync/ (NEW module)                   │
│                                                                          │
│  ┌─────────────────────────┐   ┌──────────────────────────┐             │
│  │ github-graphql-client   │   │ sync-worker              │             │
│  │ (Octokit +              │──▶│  ├─ full-sync()          │             │
│  │  paginate-graphql)      │   │  ├─ incremental-sync()   │             │
│  └────────┬─────────────────┘   │  └─ classify-batch()     │             │
│           │                     └────────┬─────────────────┘             │
│           │ fetches                      │ writes                        │
│           ▼                              ▼                               │
└──────────────────────────────────────────────────────────────────────────┘
               │                          │
               │                          │
┌──────────────┴──────────────────────────┴──────────────────────────────┐
│  DATA — prisma/schema.prisma (extended)                                 │
│  ┌─────────┐ ┌────────┐ ┌─────┐ ┌────────────┐ ┌────────────────────┐  │
│  │ Commit  │ │ Branch │ │ Tag │ │PullRequest │ │ CommitClassification│ │
│  └─────────┘ └────────┘ └─────┘ └────────────┘ └────────────────────┘  │
│  ┌──────────────────┐ ┌────────────────┐                                │
│  │ SyncJob/SyncState│ │ GithubCache(ex)│                                │
│  └──────────────────┘ └────────────────┘                                │
└─────────────────────────────────────────────────────────────────────────┘
                                          ▲
                                          │ classify-commits POST
┌─────────────────────────────────────────┴───────────────────────────────┐
│  AI CLASSIFIER — python-agent/ (existing FastAPI, NEW endpoint)         │
│  POST /api/classify-commits   (batch)                                    │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Component Responsibilities

| Component | Responsibility | Status | Concrete file(s) |
|-----------|---------------|--------|------------------|
| `CommitsPage` (legacy) | REST-based text list of commits | **untouched** | `src/app/(viewer)/[owner]/[repo]/commits/page.tsx` |
| `GraphPage` (RSC) | Load cached graph + branch/tag/PR rows; render shell; hand JSON to client | **new** | `src/app/(viewer)/[owner]/[repo]/graph/page.tsx` |
| `<CommitGraph>` (client) | Pixi stage, viewport, virtualization, hover/select | **new** | `src/components/graph/commit-graph.tsx` |
| `layout-engine` | Pure TS: commit DAG → lanes + coordinates | **new** | `src/lib/graph/layout/` |
| `graph-sync` | Full + incremental sync orchestrator | **new** | `src/lib/graph/sync/` |
| `github-graphql` | Octokit GraphQL client with paginate-graphql plugin | **new** | `src/lib/graph/github-graphql.ts` |
| `classifier-client` | POST to Python agent `/api/classify-commits` | **new** | `src/lib/graph/classifier.ts` |
| `github-client` (Octokit REST) | Existing Octokit REST client with throttling/retry | **reused** | `src/lib/github-client.ts` |
| `github-cache` (ETag) | Existing ETag cache — reused *only* for cheap ref-tip probes | **reused as-is** | `src/lib/github-cache.ts` |
| `prisma` | DB client | **reused, schema extended** | `src/lib/prisma.ts`, `prisma/schema.prisma` |
| `auth` | NextAuth session with GitHub token | **reused as-is** | `src/lib/auth.ts` |
| `python-agent` | FastAPI; new `/api/classify-commits` endpoint | **extended** | `python-agent/main.py` |

---

## 3. Recommended Project Structure (additions only)

```
prisma/
└── schema.prisma                       # extended: Commit, Branch, Tag, PullRequest,
                                        #           CommitClassification, SyncJob, SyncState

src/
├── app/
│   ├── (viewer)/[owner]/[repo]/
│   │   └── graph/
│   │       ├── page.tsx                # RSC: load + render shell
│   │       ├── loading.tsx             # Skeleton shimmer
│   │       └── error.tsx               # Error boundary
│   └── api/
│       ├── repos/[owner]/[name]/graph/route.ts          # GET graph payload
│       └── sync/repo/[owner]/[name]/
│           ├── route.ts                                  # POST trigger
│           └── status/route.ts                          # GET progress (for polling)
│
├── lib/
│   └── graph/
│       ├── github-graphql.ts           # Octokit + paginate-graphql
│       ├── sync/
│       │   ├── index.ts                # enqueueSync() / runSync()
│       │   ├── full-sync.ts            # First-time fetch
│       │   ├── incremental-sync.ts     # Since-last-sha fetch
│       │   ├── upsert.ts               # Transactional write to Prisma
│       │   ├── stale.ts                # staleness policy
│       │   └── recovery.ts             # Mark stale "running" jobs as failed on startup
│       ├── layout/
│       │   ├── index.ts                # layout(commits, refs) → LaidOutGraph
│       │   ├── lanes.ts                # Lane assignment
│       │   ├── types.ts                # Positioned node/edge types
│       │   └── __tests__/              # Fixtures-based unit tests
│       ├── classifier.ts               # POST to python-agent, batching
│       └── types.ts                    # Shared DTOs (GraphPayload, CommitNode, ...)
│
└── components/
    └── graph/
        ├── commit-graph-panel.tsx      # 'use client' root; react-query + sync hook
        ├── commit-graph-stage.tsx      # @pixi/react <Application>
        ├── commit-graph-viewport.tsx   # pan/zoom controller
        ├── commit-node.tsx             # Pixi node sprite + hit area
        ├── commit-edge.tsx             # Pixi edge draw
        ├── commit-inspector.tsx        # Side panel (shadcn, not Pixi)
        ├── use-graph-sync.ts           # react-query mutation + polling
        └── use-graph-layout.ts         # calls pure layout engine, memoized
```

### Structure Rationale

- **`src/lib/graph/`** keeps all non-UI logic together so unit tests are easy and the layout engine stays framework-free (per quality gate).
- **`src/components/graph/`** isolates Pixi.js to client-only files. Nothing in `src/lib/graph/layout/` imports Pixi — that is the key test boundary.
- **Route under `(viewer)` group** matches existing embedded-GitHub tab convention (`commits/page.tsx`, `issues/page.tsx`, `branches/page.tsx`, etc.). Tab nav already lives in `src/app/(viewer)/[owner]/[repo]/layout.tsx` — add one entry there.
- **`/api/repos/[owner]/[name]/graph`** mirrors existing REST endpoints (`/api/github/commits`, `/api/github/branches`) but is **DB-backed**, not Octokit-backed — important conceptual distinction.

---

## 4. Architectural Patterns

### Pattern 1 — Stale-While-Revalidate (SWR) at the DB layer

**What:** `GET /api/repos/[o]/[n]/graph` always returns what's currently in Prisma, then fires a background sync if data is stale. The client uses react-query; when the sync completes, the client re-fetches.

**When to use:** Whenever the cost of a fresh fetch is high (GraphQL commit pagination is expensive) but stale data is acceptable for the first paint.

**Trade-offs:**
- ✓ First paint is instant from the local DB (even for 10k-commit repos).
- ✓ Reuses the pattern RepoVault already uses for repo cards (`syncInterval` in `UserSettings`).
- ✗ Requires explicit "syncing…" UI state; users may see stale data briefly.

**Example (route handler):**
```ts
// src/app/api/repos/[owner]/[name]/graph/route.ts
export async function GET(req: NextRequest, { params }) {
  const { owner, name } = await params;
  const session = (await auth()) as SessionWithToken;
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const repo = await prisma.repo.findFirst({
    where: { owner, name, userId: session.user.id }
  });
  if (!repo) return NextResponse.json({ error: "Repo not tracked" }, { status: 404 });

  const payload = await loadGraphFromDb(repo.id);  // Prisma query, < 100ms
  const stale = isStale(payload.syncState);

  if (stale) {
    // Fire-and-forget — orchestrator runs in same Node process
    void enqueueSync(repo.id, session.accessToken);
  }

  return NextResponse.json({ ...payload, syncing: stale });
}
```

### Pattern 2 — Route-Handler-Triggered Sync Orchestrator (NO external worker)

**What:** The sync worker is **not a separate process**. It's a module (`src/lib/graph/sync/`) invoked from a `POST /api/sync/...` route handler. The handler writes a `SyncJob` row, returns 202 immediately, and schedules the actual work via `queueMicrotask` so the HTTP response returns promptly while work continues in the Node process.

**When to use:** This is the right fit for RepoVault's local-only constraint (see Q1 answer below).

**Trade-offs:**
- ✓ Zero new dependencies or processes. No Inngest, no pg-boss, no extra terminal tab.
- ✓ Syncs live in the same Next.js process — shares Prisma client, logger, in-memory caches.
- ✗ Sync is killed if the dev server restarts mid-run — mitigated by checkpointing cursor/SHA in `SyncState`.
- ✗ Concurrent syncs of the same repo must be guarded — mitigated by a DB row-level check (`SyncJob.status="running"`).

**Example (orchestrator entrypoint):**
```ts
// src/lib/graph/sync/index.ts
export async function enqueueSync(repoId: string, token: string) {
  // Short-circuit: don't stack jobs if one is already running.
  const active = await prisma.syncJob.findFirst({
    where: { repoId, status: { in: ["queued", "running"] } }
  });
  if (active) return active.id;

  const job = await prisma.syncJob.create({
    data: { repoId, status: "queued", kind: "incremental" }
  });
  // Detach so HTTP 202 can fire immediately
  queueMicrotask(() => runSync(job.id, token).catch(logger.error));
  return job.id;
}
```

### Pattern 3 — Pure TS Layout Engine (framework-agnostic)

**What:** `layout(commits, refs) → LaidOutGraph` is a pure function taking a flat commit array + ref list and outputting `{ nodes: { sha, x, y, laneIdx, color }[], edges: { fromSha, toSha, path }[] }`. No Pixi imports, no React imports, no DOM.

**When to use:** This is the quality-gate constraint — unit testable without a browser. It also enables reuse in a future server-rendered SVG preview (v0.4 polish ideas).

**Trade-offs:**
- ✓ Vitest fixtures: feed synthetic commit DAGs, assert lane assignments.
- ✓ GitKraken-style lane packing is genuinely hard; isolating it prevents UI rewrites from touching logic.
- ✗ Slightly more code than an inline implementation, but the maintainability win is significant across v0.1–v0.4.

**Example (consumer):**
```ts
// src/components/graph/use-graph-layout.ts
export function useGraphLayout(payload: GraphPayload) {
  return useMemo(() => layout(payload.commits, payload.refs), [payload]);
}
```

### Pattern 4 — Server-Boundary Data Hand-off (RSC → Client Pixi)

**What:** The RSC `page.tsx` loads data via Prisma and passes it as a prop to the client `<CommitGraphPanel payload={...} />`. No fetch round-trip for first paint. The client uses react-query with `initialData` for subsequent re-fetches after sync completion.

**When to use:** Standard Next.js 15 RSC pattern already used throughout RepoVault (the existing `commits/page.tsx` fetches in RSC and renders server-side; GitGowen inverts this so render happens on the client, but the data-on-server pattern is the same).

**Trade-offs:**
- ✓ First paint is the fastest possible — data serialized inline into the HTML stream.
- ✓ Session auth happens on the server; client never sees the GitHub token.
- ✗ Large payloads (10k commits × ~400 bytes ≈ 4 MB) inflate initial HTML. Mitigation: the RSC trims to the first N (2000 most-recent) commits for initial paint; client fetches older windows on demand in v0.2.

---

## 5. Data Flow

### Request Flow — First view of `/repo/[o]/[n]/graph`

```
User navigates → RSC /graph/page.tsx
  ↓
  auth() → SessionWithToken        (reuses src/lib/auth.ts)
  ↓
  prisma.repo.findFirst({ owner, name, userId }) → Repo row
  ↓
  prisma.commit.findMany({ where: { repoId }, take: 2000, orderBy: committedAt desc })
  prisma.branch.findMany({ where: { repoId }})
  prisma.tag.findMany({ where: { repoId }})
  prisma.pullRequest.findMany({ where: { repoId }})
  prisma.syncState.findUnique({ where: { repoId }})
  ↓
  If commits.length === 0 OR syncState == null:
    render <EmptyGraph syncing />; client immediately POSTs /api/sync/repo
  Else:
    render <CommitGraphPanel payload={...} />
       ↓ on mount (client)
       if stale → POST /api/sync/repo/[o]/[n]   (fire-and-forget; returns 202 + jobId)
       poll GET /api/sync/repo/[o]/[n]/status?jobId=... every 2s until "completed"
       on complete → queryClient.invalidateQueries(["graph", o, n])
       → GET /api/repos/[o]/[n]/graph → re-render with fresh data
```

### Request Flow — Background Sync (full)

```
POST /api/sync/repo/[o]/[n]   (no SyncState yet → kind = "full")
  ↓
  enqueueSync():
    - Prisma: SyncJob { status: "queued", kind: "full" }
    - queueMicrotask(() => runSync(jobId, token))
    - HTTP 202 { jobId }        (response returns here)
  │
  └── runSync(jobId, token):
      ↓
      octokit.graphql.paginate(COMMITS_QUERY, { owner, name, after: null })
        ↓ page N = 100 commits (max allowed by GitHub)
        → transform to Prisma shape
        → prisma.commit.createMany({ data, skipDuplicates: true })   (batch of 100)
        → prisma.syncJob.update({ progress: totalCommits, lastCursor: endCursor })
      ↓ (loop until pageInfo.hasNextPage === false)
      ↓
      fetchBranches + fetchTags + fetchPRs (separate smaller queries)
      ↓
      prisma.syncState.upsert({ headSha, lastFullSyncAt, lastCommitCursor })
      ↓
      classifier.classifyPending(repoId, { wantExplanation: userSettings.enableAiExplanations })
        → batches of 20, POST to python-agent
      ↓
      prisma.syncJob.update({ status: "completed", completedAt: now })
```

### Request Flow — Incremental Sync

```
POST /api/sync/repo/[o]/[n]   (SyncState exists → kind = "incremental")
  ↓
  Read syncState.headSha (last known HEAD)
  ↓
  Cheap probe: octokit.graphql(`query { repository { defaultBranchRef { target { oid }}}}`)
    → currentHead
  ↓
  if currentHead === syncState.headSha:
    SyncJob.status = "completed" (no-op)                      [saves all GraphQL cost]
  else:
    octokit.graphql.paginate(COMMITS_QUERY, { since: syncState.headSha, ... })
      → fetch only new commits, paginate forward
    prisma.commit.createMany({ skipDuplicates: true })
    Re-fetch branches/tags (small; always full refresh)
    classifier.classifyPending(repoId)                         [only new SHAs]
    prisma.syncState.update({ headSha: currentHead, lastIncrementalAt: now })
```

### Client State Management

```
react-query key: ["graph", owner, name]
  ↓ initialData from RSC-passed prop (no fetch on first paint)
  ↓
useGraphLayout() memoized on payload   → PixiJS render
  ↓
Sync mutation: useMutation(POST /api/sync/...)
  ↓ onSuccess: receives jobId
Poll status: useQuery(refetchInterval: 2000, enabled: !!jobId)
  ↓ onSuccess: if status=="completed" → queryClient.invalidateQueries(["graph", o, n])
```

**Zustand is NOT needed for the graph itself** — all state (selected commit, viewport offset, zoom) is local to `<CommitGraphPanel>`. Zustand only becomes relevant in v0.2 if filter chips need cross-component state.

---

## 6. Answers to the Seven Architecture Questions

### Q1 — Background Sync Worker Placement

**Recommendation: Route-handler-triggered in-process orchestrator with a SQLite `SyncJob` table as the queue. NO external worker.**

**Evaluation against RepoVault constraints:**

| Option | Verdict | Why |
|--------|---------|-----|
| Next.js route handler + client polling | ✓ **Choose** | Matches existing `npm run dev` single-process model. Zero new deps. |
| Separate Node process spawned with `concurrently` (like python-agent) | ✗ Reject | Adds a third process to `dev:all`. Zero benefit — Next.js can already run long-lived work in the same Node process since this is a local-only dev app. |
| Inngest / Trigger.dev | ✗ Reject | Violates local-only, no-external-services constraint (`PROJECT.md` lines 87, 107). |
| pg-boss-style job queue in SQLite | ✓ **Adopt a simplified version** | Use a plain `SyncJob` Prisma table for observability + crash recovery, but invoke work inline via `queueMicrotask` rather than running a separate worker daemon. |

**Concrete mechanism:**

1. `POST /api/sync/repo/[o]/[n]` → creates `SyncJob { status: "queued" }` row, returns HTTP 202 with `{ jobId }`.
2. Handler calls `queueMicrotask(() => runSync(jobId, token))` — returns immediately but schedules work on the Node event loop.
3. `runSync` updates `SyncJob.progress` periodically so the client can poll `GET /api/sync/repo/[o]/[n]/status?jobId=...`.
4. On process restart, a startup hook in `src/lib/graph/sync/recovery.ts` marks any orphaned `status="running"` jobs as `status="failed"` with an `error: "server restart"` message so the user can retry cleanly from the UI.

**Integration points:**
- New: `src/lib/graph/sync/*`, `src/app/api/sync/repo/[owner]/[name]/route.ts`, `.../status/route.ts`
- Extended: `prisma/schema.prisma` (adds `SyncJob`, `SyncState`)
- No changes to: `src/lib/github-client.ts`, `src/lib/github-cache.ts`, `python-agent/` (except classifier endpoint in Q4)

**Confidence:** HIGH — the pattern is common in Next.js apps; matches dev-only, single-user architecture; explicit in Next.js docs that long-running work after response is supported.

---

### Q2 — Schema Design for Git History in SQLite

**New models (append to `prisma/schema.prisma`):**

```prisma
model Commit {
  sha            String    @id                      // 40-char hex, natural PK
  repoId         String
  repo           Repo      @relation(fields: [repoId], references: [id], onDelete: Cascade)

  // Parents: JSON array of SHAs. Keep denormalized — SQLite has no array type,
  // and a closure table adds write amplification for no real query win.
  // For graph walks we load into memory (2k commits easily) and walk in TS.
  parentShas     String                              // JSON: '["abc...","def..."]'

  authorName     String
  authorEmail    String
  authorLogin    String?                             // GitHub login if resolvable
  authoredAt     DateTime
  committerName  String
  committerEmail String
  committedAt    DateTime

  message        String                              // First line (headline) only
  messageFull    String?                             // Optional: full message if already fetched

  additions      Int?
  deletions      Int?
  changedFiles   Int?

  firstSeenAt    DateTime  @default(now())           // Detect force-push / rewrite

  classification CommitClassification?               // 1:1 — separate table for re-classify
  prCommits      PullRequestCommit[]

  @@index([repoId, committedAt(sort: Desc)])         // primary scan order
  @@index([repoId, authoredAt(sort: Desc)])
  @@index([repoId, authorEmail])
}

model Branch {
  id            String   @id @default(cuid())
  repoId        String
  repo          Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)
  name          String
  headSha       String
  isDefault     Boolean  @default(false)
  isProtected   Boolean  @default(false)
  updatedAt     DateTime @updatedAt

  @@unique([repoId, name])
  @@index([repoId])
}

model Tag {
  id            String   @id @default(cuid())
  repoId        String
  repo          Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)
  name          String
  targetSha     String
  isAnnotated   Boolean  @default(false)
  taggedAt      DateTime?
  message       String?

  @@unique([repoId, name])
  @@index([repoId])
}

// HEAD is modeled implicitly: whichever Branch has isDefault=true is HEAD.
// No separate Ref table — YAGNI for v0.1. If v0.3 (global graph) needs a
// unified ref view, introduce a Ref table then.

model PullRequest {
  id             String   @id @default(cuid())
  repoId         String
  repo           Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)
  number         Int
  title          String
  state          String                             // "open" | "closed" | "merged"
  authorLogin    String?
  baseBranch     String
  headBranch     String
  headSha        String                             // tip of the PR branch
  mergeCommitSha String?                            // if merged
  createdAt      DateTime
  updatedAt      DateTime
  closedAt       DateTime?
  mergedAt       DateTime?
  commits        PullRequestCommit[]

  @@unique([repoId, number])
  @@index([repoId, state])
  @@index([headSha])
}

model PullRequestCommit {
  // Join table: PR → commits included in the PR.
  prId      String
  pr        PullRequest @relation(fields: [prId], references: [id], onDelete: Cascade)
  commitSha String
  commit    Commit      @relation(fields: [commitSha], references: [sha])

  @@id([prId, commitSha])
  @@index([commitSha])
}

model CommitClassification {
  // Separate table (1:1) so re-classification doesn't touch Commit rows (preserving firstSeenAt).
  commitSha          String    @id
  commit             Commit    @relation(fields: [commitSha], references: [sha], onDelete: Cascade)

  types              String                         // JSON: ["feat","refactor"]
  domains            String                         // JSON: ["auth","db"]
  explanation        String?                        // Nullable: populated only if enableAiExplanations
  modelUsed          String                         // Which classifier/model produced this
  classifiedAt       DateTime  @default(now())
  classifyingVersion Int       @default(1)          // Bump to force re-classification on next sync
}

model SyncState {
  // 1:1 with Repo. Records "where we are" so incremental sync can resume.
  repoId              String    @id
  repo                Repo      @relation(fields: [repoId], references: [id], onDelete: Cascade)

  headSha             String?                       // Last-known default-branch HEAD
  lastCommitCursor    String?                       // GraphQL endCursor of last synced page
  lastFullSyncAt      DateTime?
  lastIncrementalAt   DateTime?
  totalCommits        Int       @default(0)
  totalBranches       Int       @default(0)

  @@index([lastIncrementalAt])
}

model SyncJob {
  id            String    @id @default(cuid())
  repoId        String
  kind          String                              // "full" | "incremental" | "classify-only"
  status        String                              // "queued" | "running" | "completed" | "failed"
  progress      Int       @default(0)               // commits synced so far
  totalEstimate Int?                                // best-effort, null if unknown
  lastCursor    String?                             // resume cursor for retry
  error         String?
  startedAt     DateTime  @default(now())
  completedAt   DateTime?

  @@index([repoId, status])
  @@index([status, startedAt])
}
```

**One-line extension to the existing `Repo` model:**
```prisma
model Repo {
  // ... existing fields ...
  commits         Commit[]
  branches        Branch[]
  tags            Tag[]
  pullRequests    PullRequest[]
  syncState       SyncState?
}
```

**One-line extension to `UserSettings`:**
```prisma
model UserSettings {
  // ... existing fields ...
  enableAiExplanations Boolean @default(false)
  graphStalenessMs     Int     @default(300000)     // 5 min, user-tunable
}
```

**Rationale for key decisions:**

| Decision | Why |
|----------|-----|
| `Commit.sha` as PK (not surrogate) | SHAs are globally unique; saves a join and one index. Makes `PullRequestCommit` FK trivial. |
| `parentShas` as JSON, not closure table | v0.1 graph walks happen in-memory client-side (2k commits easily). Closure table = 5–10× write amplification for zero query benefit. Revisit v0.3 if global graph needs DB-side ancestry. |
| `CommitClassification` as a separate 1:1 table | Lets us re-classify in the background without rewriting `Commit` rows. Cleanly models opt-in explanations — `explanation: null` when `enableAiExplanations=false`. |
| No `Diff` / `FileChange` table | Fetch diffs on demand via Octokit when the user clicks a commit. Storing diffs inflates SQLite for marginal UX gain. |
| No `Ref` table in v0.1 | YAGNI. `Branch + Tag + isDefault` covers the v0.1 UI. Add a unified `Ref` model in v0.3 if multi-repo graphs need it. |
| `SyncJob` separate from `SyncState` | `SyncState` = current state (1 per repo); `SyncJob` = history of attempts (many per repo). Separation enables a "recent syncs" dev panel. |
| JSON arrays for `types`, `domains` | SQLite + Prisma has no array support. JSON strings are cheap read/write; filtering by type (v0.2 feature) can be in-memory filter after load. If filter perf becomes an issue, add a `CommitLabel` join table later. |
| `classifyingVersion` field | Versioning the classifier prompt/taxonomy — bump the constant when we materially change classification, forces re-classify on next sync without a separate migration. |

**Confidence:** HIGH.

---

### Q3 — Sync Coordination: Full vs Incremental + Staleness

**Policy table:**

| Trigger | Action | Staleness threshold |
|---------|--------|---------------------|
| First view of graph tab for a repo | **Full sync** (UI shows progress; graph renders empty until first page lands) | — (no prior state) |
| `lastIncrementalAt` < 5 min ago | **Skip** (data fresh) | 5 min (default, user-tunable via `graphStalenessMs`) |
| 5 min < last < 1 hour | **Incremental sync in background** (SWR — serve DB, refresh silently) | 5 min |
| last > 1 hour | **Incremental sync in foreground** (brief spinner overlay) | 1 hour |
| User clicks "Resync" button | **Incremental sync** (always, with explicit UI) | — |
| `lastFullSyncAt` > `UserSettings.syncInterval` (default 1 day) | **Full sync** next view | depends on setting |
| Incremental detects HEAD SHA unchanged | **Skip entirely** (zero cost) | — |

**Concrete client flow — `useGraphSync`:**

```ts
// src/components/graph/use-graph-sync.ts
export function useGraphSync(owner: string, name: string, initialPayload: GraphPayload) {
  const queryClient = useQueryClient();

  // Serve DB data immediately, refetch on sync complete.
  const query = useQuery({
    queryKey: ["graph", owner, name],
    queryFn: () => fetch(`/api/repos/${owner}/${name}/graph`).then(r => r.json()),
    initialData: initialPayload,            // from RSC — zero fetch on first paint
    staleTime: 5 * 60 * 1000,
  });

  const sync = useMutation({
    mutationFn: () =>
      fetch(`/api/sync/repo/${owner}/${name}`, { method: "POST" })
        .then(r => r.json()),               // { jobId }
  });

  useEffect(() => {
    if (query.data?.syncing) sync.mutate();
  }, []);

  useQuery({
    queryKey: ["sync-status", sync.data?.jobId],
    queryFn: () =>
      fetch(`/api/sync/repo/${owner}/${name}/status?jobId=${sync.data!.jobId}`)
        .then(r => r.json()),
    enabled: !!sync.data?.jobId,
    refetchInterval: (d) => d?.status === "completed" || d?.status === "failed" ? false : 2000,
    onSuccess: (d) => {
      if (d.status === "completed") {
        queryClient.invalidateQueries({ queryKey: ["graph", owner, name] });
      }
    },
  });

  return query;
}
```

**Composition with the existing ETag cache (`src/lib/github-cache.ts`):**

The ETag cache **stays in use** exclusively for the other 7 viewer tabs (REST Octokit calls). The graph sync uses a **different data path**:
- Graph sync calls GitHub GraphQL via `@octokit/plugin-paginate-graphql` against `/graphql`.
- ETag doesn't apply cleanly to GraphQL (no ETag on POST /graphql).
- Instead, graph sync uses **per-branch HEAD SHA comparison** as the "nothing changed" signal — functionally equivalent to ETag's 304 behavior, but GraphQL-native.

**The one place they compose:** Before kicking off a GraphQL sync, graph code issues a **cheap REST call** via `cachedGitHubFetch('https://api.github.com/repos/:o/:n')` to read `default_branch` and `pushed_at`. If `pushed_at <= SyncState.lastIncrementalAt`, skip the GraphQL sync entirely. That probe gets a 304 for free via the existing ETag layer on subsequent polls — big win for frequently-viewed but quiet repos.

**Confidence:** HIGH for the flow. MEDIUM for the exact threshold numbers (5min/1hr) — those are informed defaults that should be tunable via `UserSettings.graphStalenessMs`.

---

### Q4 — Python AI Scout Agent Integration (Classifier)

**HTTP contract (add to `python-agent/main.py`):**

```python
# POST /api/classify-commits

class ClassifyCommitItem(BaseModel):
    sha: str
    repoFullName: str                        # "owner/name" — context only
    message: str                             # First line (headline)
    messageFull: Optional[str] = None
    authorEmail: Optional[str] = None
    changedFiles: Optional[List[str]] = None # Top 10 paths — helps domain inference
    wantExplanation: bool = False

class ClassifyCommitsRequest(BaseModel):
    commits: List[ClassifyCommitItem]        # batch
    model: Optional[str] = None              # override provider default

class ClassifyCommitResult(BaseModel):
    sha: str
    types: List[str]                         # ["feat"], ["fix","refactor"], ...
    domains: List[str]                       # ["auth","ui","db",...] — freeform low-cardinality
    explanation: Optional[str] = None
    confidence: float                        # 0.0–1.0

class ClassifyCommitsResponse(BaseModel):
    results: List[ClassifyCommitResult]
    modelUsed: str
    totalTokens: int

@app.post("/api/classify-commits")
async def classify_commits(req: ClassifyCommitsRequest) -> ClassifyCommitsResponse: ...
```

**Batching strategy: 20 commits per request.**
- Rationale: Claude/Gemini handle 20 short messages in one prompt (~5k tokens) with one LLM call. Reduces latency ~20× and token overhead ~3× vs per-commit calls.
- Next.js side: `classifyPending(repoId)` queries unclassified SHAs, chunks into 20s, fires requests with `p-map` or equivalent (concurrency 4 to stay within CLI subprocess limits the python-agent already manages).

**Invocation pattern: Next.js pushes, NOT Python polls.**

| Option | Verdict |
|--------|---------|
| **Next.js sync worker calls Python after commits land** | ✓ **Choose** |
| Python agent polls DB for unclassified commits | ✗ Reject |

**Why push from Next.js:**
1. **Locality:** The sync worker already knows *which* commits are new; no need for Python to re-query.
2. **Sequencing:** Classification must happen *after* `prisma.commit.createMany` completes. Easy in TS (`await upsert; await classify`), awkward with polling.
3. **No Prisma in Python:** The Python agent currently doesn't touch SQLite (only SearXNG + CLI subprocesses). Keep that boundary intact to avoid cross-language schema coupling.

**Caching: skip if already classified at current version.**
- Query pre-filter: `prisma.commit.findMany({ where: { repoId, classification: null } })` — simple and fast.
- Version gate: when `classifyingVersion` constant bumps, widen the query to `OR: [{ classification: null }, { classification: { classifyingVersion: { lt: CURRENT } }}]`.
- For v0.1: never re-classify automatically. A manual "Re-classify all" admin action is a v0.4 feature.

**Concrete integration file:**

```ts
// src/lib/graph/classifier.ts
const AGENT_URL = process.env.PYTHON_AGENT_URL || "http://localhost:8010";  // same var as rest of app
const CURRENT_VERSION = 1;

export async function classifyPending(
  repoId: string,
  opts: { wantExplanation: boolean; repoFullName: string }
) {
  const unclassified = await prisma.commit.findMany({
    where: { repoId, classification: null },
    select: { sha: true, message: true, messageFull: true, authorEmail: true, changedFiles: true },
    take: 2000,                                     // hard cap per sync
  });

  if (unclassified.length === 0) return;

  const batches = chunk(unclassified, 20);
  await pMap(batches, async (batch) => {
    const res = await fetch(`${AGENT_URL}/api/classify-commits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commits: batch.map(c => ({
          sha: c.sha,
          repoFullName: opts.repoFullName,
          message: c.message,
          messageFull: opts.wantExplanation ? c.messageFull ?? undefined : undefined,
          authorEmail: c.authorEmail ?? undefined,
          wantExplanation: opts.wantExplanation,
        })),
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Classifier failed: ${res.status}`);
    const { results, modelUsed, totalTokens } = await res.json();

    await prisma.$transaction(results.map((r: any) =>
      prisma.commitClassification.upsert({
        where: { commitSha: r.sha },
        create: {
          commitSha: r.sha,
          types: JSON.stringify(r.types),
          domains: JSON.stringify(r.domains),
          explanation: r.explanation ?? null,
          modelUsed,
          classifyingVersion: CURRENT_VERSION,
        },
        update: {
          types: JSON.stringify(r.types),
          domains: JSON.stringify(r.domains),
          explanation: r.explanation ?? null,
          modelUsed,
          classifyingVersion: CURRENT_VERSION,
        },
      })
    ));

    // Log to existing AIUsage table
    await prisma.aIUsage.create({
      data: { feature: "commit-classify", provider: "python-agent",
              model: modelUsed, inputTokens: 0, outputTokens: totalTokens, costEstimate: 0 },
    });
  }, { concurrency: 4 });
}
```

**Integration points with existing code:**
- Python agent URL: reuses the existing `PYTHON_AGENT_URL` env var (`src/app/api/ai/cli-status/route.ts:4`, `src/lib/ai/providers/gemini-cli.ts:12`).
- Settings: `enableAiExplanations` flag lives on the existing `UserSettings` model.
- Usage tracking: reuses the existing `AIUsage` model pattern.
- The Python agent already has LLM provider glue (`_call_claude`, `_call_gemini`) — the new endpoint reuses them.

**Confidence:** HIGH — contract follows the FastAPI/Pydantic patterns already in `python-agent/main.py`; batching is standard for LLM classification workloads.

---

### Q5 — Pixi.js Client Component Boundary

**Recommendation:** `@pixi/react` v8+ with a thin client-component wrapper, dynamic-imported to keep the bundle off non-graph routes.

**Component tree:**

```
/repo/[owner]/[name]/graph/page.tsx              [SERVER COMPONENT]
│   - runs Prisma queries
│   - loads first 2000 commits + all branches/tags/PRs + syncState
│   - renders shell + passes payload as JSON prop
│
└── <CommitGraphPanel payload={...} owner={...} name={...}>      ['use client']
    │   - Client boundary wrapper; hosts react-query if not already global
    │   - useGraphSync() → SWR + polling
    │   - Renders loading / error / data states
    │
    ├── <CommitInspector commit={selected} />    [regular React + shadcn/ui]
    │       Side panel — NOT Pixi. Plain React, reuses existing card styling.
    │
    └── <CommitGraphStage payload={query.data}>  [Pixi via @pixi/react]
        │   - Wraps <Application> from @pixi/react
        │   - Computes layout via useGraphLayout() (memoized, pure TS)
        │   - Dynamic-imported to avoid SSR bundle bloat
        │
        ├── <Viewport>                            [pan/zoom container]
        │   - pixi-viewport or custom pointer handlers
        │   - Exposes visible-rect → children
        │
        ├── <CommitNodes nodes={visibleNodes}>   [viewport virtualization]
        │   - Filters layout.nodes to viewport rect ± overscan
        │   - Renders one <CommitNode> per visible commit
        │
        └── <CommitEdges edges={visibleEdges}>
            - Edges with at least one endpoint in viewport
```

**Key boundary decisions:**

1. **`page.tsx` is server; everything under it is client.** Pixi uses `window`/`document`/canvas — cannot run in RSC. The server component imports the client component and passes serializable props.

2. **Dynamic-import the Pixi subtree** to keep the app-wide bundle small:
   ```tsx
   // src/components/graph/commit-graph-panel.tsx
   'use client';
   const CommitGraphStage = dynamic(
     () => import("./commit-graph-stage").then(m => m.CommitGraphStage),
     { ssr: false, loading: () => <GraphSkeleton /> }
   );
   ```
   Pixi's ~200 KB won't ship until the graph tab is actually visited.

3. **Layout engine is NOT a component.** It's pure TS in `src/lib/graph/layout/`. `useGraphLayout()` just calls `layout(payload)` and memoizes.

4. **Virtualization strategy:**
   - After layout: `nodes` is a flat array with `(x, y)` coordinates (lane × time-slot).
   - On viewport pan/zoom: compute visible rect → slice `nodes` + `edges` → pass to `<CommitNodes>` / `<CommitEdges>`.
   - Target: never render > ~500 Pixi objects simultaneously, even for 10k-commit repos.
   - Edge case: edges spanning outside viewport still need endpoints inside — include edges where *either* endpoint is visible.

5. **Data hand-off:** Plain JSON props. No serialization concerns — all DTOs in `src/lib/graph/types.ts` use ISO-string dates. If richer types are needed later, react-query's `dehydrate/hydrate` with `superjson` is the escape hatch; overkill in v0.1.

**New dependencies:** `pixi.js`, `@pixi/react`, optionally `pixi-viewport` for the pan/zoom primitive.

**No Pixi imports** anywhere outside `src/components/graph/*`.

**Confidence:** HIGH — `@pixi/react` v8 officially supports Next.js 15 App Router per their docs. Dynamic-import-with-`ssr:false` is the standard React 19 pattern for canvas libraries.

---

### Q6 — New API Routes (v0.1 surface area)

| Method | Path | Purpose | Handler file |
|--------|------|---------|--------------|
| GET | `/api/repos/[owner]/[name]/graph` | Returns `{ commits, branches, tags, pullRequests, syncState, syncing }` from DB. Triggers background sync if stale. | `src/app/api/repos/[owner]/[name]/graph/route.ts` |
| POST | `/api/sync/repo/[owner]/[name]` | Enqueues a sync job. Returns `{ jobId, status: "queued" }`. Detached from response. | `src/app/api/sync/repo/[owner]/[name]/route.ts` |
| GET | `/api/sync/repo/[owner]/[name]/status?jobId=...` | Returns `{ jobId, status, progress, totalEstimate, error? }`. Client polls. | `src/app/api/sync/repo/[owner]/[name]/status/route.ts` |

**Intentionally deferred from v0.1:**

| Method | Path | Decision |
|--------|------|----------|
| GET `/api/repos/[o]/[n]/commits/[sha]/details` | **Defer** — reuse existing `/api/github/commits/[sha]` for diff fetch; if that's insufficient, add in v0.2. |
| POST `/api/repos/[o]/[n]/commits/[sha]/reclassify` | **Defer** to v0.4 polish. |
| GET `/api/repos/[o]/[n]/graph/window?from=&to=` | **Defer** — v0.1 caps at 2000 initial commits; pagination is v0.2 if users hit the cap. |

**What we're explicitly NOT adding:**
- No mutations against GitHub (the feature is read-only per `PROJECT.md` line 16).
- No GraphQL API *from our side* — we consume GitHub GraphQL but expose plain REST JSON, matching existing RepoVault conventions.
- No webhooks (local-only — no server reachable from GitHub).

**Route auth pattern (reused):** Every new route calls `await auth()` and checks `session?.accessToken`, identical to `src/app/api/github/commits/route.ts:8-10`.

**Confidence:** HIGH — surface minimal by design; follows existing RepoVault conventions.

---

### Q7 — Suggested Build Order & Parallelization

**Dependency graph:**

```
A1 (schema + GraphQL client)
   │
   ├──→ A2 (sync worker) ──→ B (AI classifier) ──┐
   │                                               ▼
   │                                            D (integration)
   │                                               ▲
   │                                    E.1 → E.2 ─┘
   └──────────────────────────────────────┘
C (layout engine, pure TS) ─────────────→ E.1 (Pixi shell, fixture-fed)
```

**Recommended ordering with parallelization:**

| Order | Phase | Starts when | Parallel with |
|-------|-------|-------------|---------------|
| 1 | **A1** — Prisma schema + migration + GraphQL client module + shared types | Day 0 | C |
| 1 | **C** — Pure TS layout engine + Vitest fixtures | Day 0 (no DB dep) | A1 |
| 2 | **A2** — Sync worker (full + incremental) | A1 done | E.1 |
| 2 | **E.1** — Pixi stage skeleton, fixture-fed | C done (consumes types + `layout()`) | A2 |
| 3 | **B** — Classifier module + Python `/api/classify-commits` endpoint | A1 done (needs `Commit` + `CommitClassification`) | E.2 |
| 3 | **E.2** — Viewport, virtualization, inspector panel | E.1 done | B |
| 4 | **D** — Graph API routes + `page.tsx` + tab nav link | A2 + C + E.2 done | — |
| 5 | **Integration + UAT** | D done | — |

**Key parallelization wins:**

1. **C + A1 on Day 0:** The layout engine needs only type definitions (`Commit`, `Branch`, `Tag`), not a running DB. Freeze the DTO shape in `src/lib/graph/types.ts` on Day 0; both A1 and C code against it independently. Saves roughly one phase-width of wall time.

2. **E.1 against fixtures:** Once C publishes `layout()` + types, the UI developer builds the Pixi shell with synthetic data. No backend needed. When A2 + D ship, swap fixture import for real fetch.

3. **A1/A2 split is the critical unblock:** Without splitting, B (classifier) is blocked until the full sync worker ships. With the split, B unblocks as soon as A1 schema is merged — days not weeks.

4. **B can develop in isolation** with a curl + seeded SHAs once the schema exists. The classifier doesn't depend on the sync worker; it just needs rows in `Commit`. A tiny seed script suffices.

**Recommended branch topology:**

| Branch | Contents | Depends on |
|--------|----------|------------|
| `gitgowen/phase-a1-schema` | schema.prisma additions + migration + `src/lib/graph/github-graphql.ts` + `src/lib/graph/types.ts` | master |
| `gitgowen/phase-c-layout` | `src/lib/graph/layout/*` + Vitest tests | types-only fork of A1 |
| `gitgowen/phase-a2-sync` | `src/lib/graph/sync/*` + sync API routes | A1 |
| `gitgowen/phase-b-classifier` | `src/lib/graph/classifier.ts` + python-agent endpoint + UserSettings flag | A1 |
| `gitgowen/phase-e1-pixi-shell` | Component scaffolding + fixture wiring | C |
| `gitgowen/phase-e2-pixi-viewport` | Viewport, virtualization, inspector | E1 |
| `gitgowen/phase-d-integration` | Graph `page.tsx`, `/api/repos/.../graph` route, tab nav link | A2 + B + E2 |

**Risk callout:** Phase C (layout engine) is the hardest single component (GitKraken-style lane packing is a known-hard graph problem). Starting it Day 0 provides the most algorithmic iteration time and is the single biggest schedule lever.

**Confidence:** HIGH on dependencies; MEDIUM on the actual parallelization wall-time win — depends on team size executing.

---

## 7. Scaling Considerations

RepoVault is **single-user, local-only** per `PROJECT.md` constraints. "Scaling" here means "handles a user with 200 repos where some have 10k+ commits," not "many users."

| Scale | Concerns | Adjustments |
|-------|----------|-------------|
| 1–10 repos, <1k commits each | None | No changes needed. |
| 50 repos, 1–3 with 10k commits | Initial full sync of a big repo takes minutes | Progress UI + resume-from-cursor in `SyncJob.lastCursor`. Cap initial render at 2000 commits. |
| 200 repos, several with 20k+ commits | SQLite file size (400 B × 1M commits ≈ 400 MB) | Add setting "max commits per repo" default 5000. SQLite handles multi-GB; JSON → client is the bottleneck. |
| Pathological (Linux kernel, 1M+ commits) | GraphQL pagination = hours; browser can't layout 1M nodes | **Out of scope v0.1.** Hard cap with UI message: "This repo has 1M commits. Showing most recent 5000. Adjust in Settings." |

### Scaling Priorities (what breaks first)

1. **Client bundle size** if Pixi ships to every route → **fix: dynamic import** (already designed in).
2. **Initial payload size** (10k commits × 400 B = 4 MB JSON in HTML) → **fix: cap at 2000 initial; load older on scroll (v0.2)**.
3. **SQLite write contention** during full sync (10k INSERTs) → **fix: `createMany` in batches of 500 inside a transaction**.
4. **Layout compute time** on large commits → **fix: Web Worker in v0.2 if testing shows >500 ms for 5000 commits**.
5. **GraphQL rate limit** (5000 points/hour) → **fix: back-off via `syncInterval` setting + ETag-REST probe before GraphQL**.

---

## 8. Anti-Patterns (Integration-Specific)

### AP1 — Importing Pixi.js in the layout engine

**What people do:** Shortcut by using Pixi's `Graphics` inside `layout()` for coordinate math.
**Why wrong:** Breaks testability (Pixi needs a DOM); couples logic to a renderer; future SSR preview becomes impossible.
**Do instead:** Layout emits plain `{ x, y, laneIdx }`. The renderer consumes those coords. Zero shared imports across `src/lib/graph/layout/` and `src/components/graph/`.

### AP2 — Awaiting full sync inside the route handler

**What people do:** `POST /api/sync/...` awaits `runSync()` before responding.
**Why wrong:** HTTP times out; user loses result on tab close; can't show progress.
**Do instead:** Handler returns 202 with `jobId` immediately; `runSync` runs via `queueMicrotask`; client polls status endpoint.

### AP3 — Storing the GitHub access token in `SyncJob`

**What people do:** To "resume failed sync" after restart, they stash the token in the row.
**Why wrong:** Tokens in DB = security liability + they expire + violates RepoVault's session-scoped token pattern.
**Do instead:** Failed jobs stay failed until the user re-opens the graph page (fresh session → fresh token). `SyncState.headSha + lastCommitCursor` let the next sync pick up where the last left off without persisting any token.

### AP4 — Rendering every node in Pixi and letting the GPU cull

**What people do:** For 10k commits, instantiate 10k `<CommitNode>` components.
**Why wrong:** `@pixi/react` has per-component reconciliation cost. 10k-node mount = seconds.
**Do instead:** Viewport-based virtualization — only mount nodes whose `(x, y)` falls within visible rect ± overscan. Typical visible set: 200–500 nodes.

### AP5 — Writing commits without a transaction

**What people do:** Loop over a page of commits doing `prisma.commit.create()` per row.
**Why wrong:** SQLite auto-commits each statement; 100 inserts = 100 disk syncs (~500 ms). Partial failure leaves orphans.
**Do instead:** `prisma.commit.createMany({ data, skipDuplicates: true })` in batches of 500 wrapped in `prisma.$transaction`.

### AP6 — Re-classifying every commit on every sync

**What people do:** After each incremental sync, re-classify all commits "for consistency."
**Why wrong:** Each classification is an LLM call. 10k commits × daily = expensive and pointless.
**Do instead:** `classifyPending()` filters to `classification: null` only. Version the prompt; bump `classifyingVersion` to force re-classify only when the taxonomy actually changes.

### AP7 — Mixing graph sync into the existing `GithubCache` layer

**What people do:** Reuse `cachedGitHubFetch` for GraphQL by passing the `/graphql` URL.
**Why wrong:** `cachedGitHubFetch` is tuned for REST + ETag; GraphQL is always POST with a body; the cache key (URL-only) is insufficient; ETag semantics differ.
**Do instead:** Keep the two paths separate. GraphQL uses `@octokit/plugin-paginate-graphql` directly in `src/lib/graph/github-graphql.ts`. REST-path ETag cache stays exclusively for REST Octokit calls.

---

## 9. Integration Points (Concrete File Paths)

### Existing files GitGowen **reuses unchanged**

| File | Used for |
|------|----------|
| `src/lib/github-client.ts` | Octokit REST client (throttling/retry) for ref-tip probes |
| `src/lib/github-cache.ts` | REST ETag cache for the cheap `/repos/:o/:n` staleness probe |
| `src/lib/auth.ts` | `auth()` + `SessionWithToken` in every new route |
| `src/lib/prisma.ts` | Shared Prisma client |
| `src/lib/logger.ts` | Logging inside the sync worker |
| `src/app/api/github/commits/route.ts` | Kept intact for the legacy commits tab; graph tab is a separate page |

### Existing files GitGowen **modifies**

| File | Modification |
|------|--------------|
| `prisma/schema.prisma` | Append `Commit`, `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `SyncState`, `SyncJob`; add relations on `Repo`; add `enableAiExplanations` + `graphStalenessMs` to `UserSettings`. |
| `src/app/(viewer)/[owner]/[repo]/layout.tsx` | Add "Graph" tab link to the existing tab-nav layout. |
| `python-agent/main.py` | Add `POST /api/classify-commits` endpoint + `ClassifyCommit*` Pydantic models; reuse existing `_call_claude` / `_call_gemini` helpers. |
| `package.json` | Add `pixi.js`, `@pixi/react`, `@octokit/plugin-paginate-graphql`, optionally `pixi-viewport`, `p-map`. |

### Wholly new files

```
src/lib/graph/
  types.ts
  github-graphql.ts
  classifier.ts
  sync/
    index.ts
    full-sync.ts
    incremental-sync.ts
    upsert.ts
    stale.ts
    recovery.ts
  layout/
    index.ts
    lanes.ts
    types.ts
    __tests__/
      fixtures/*.json
      layout.test.ts

src/app/api/
  repos/[owner]/[name]/graph/route.ts
  sync/repo/[owner]/[name]/route.ts
  sync/repo/[owner]/[name]/status/route.ts

src/app/(viewer)/[owner]/[repo]/graph/
  page.tsx
  loading.tsx
  error.tsx

src/components/graph/
  commit-graph-panel.tsx
  commit-graph-stage.tsx
  commit-graph-viewport.tsx
  commit-node.tsx
  commit-edge.tsx
  commit-inspector.tsx
  use-graph-sync.ts
  use-graph-layout.ts
```

---

## 10. Sources

- [Pixi/React v8 docs](https://react.pixijs.io/) — verified Next.js App Router support, `Application` component API. HIGH confidence.
- [pixijs/pixi-react on GitHub](https://github.com/pixijs/pixi-react) — confirmed `@pixi/react` works with Next.js and Remix; declarative JSX rendering. HIGH confidence.
- [Next.js Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) — verified `'use client'` boundary and RSC → client prop serialization. HIGH confidence.
- [nextjs-pixijs-example](https://github.com/thierryc/nextjs-pixijs-example) — reference for dynamic-import + `ssr: false` pattern. MEDIUM confidence (community example).
- [GitHub GraphQL Pagination Guide](https://docs.github.com/en/graphql/guides/using-pagination-in-the-graphql-api) — verified cursor pagination, `first:100` cap, `after: endCursor` pattern. HIGH confidence.
- [Octokit paginate-graphql plugin](https://github.com/octokit/plugin-paginate-graphql.js) — handles multi-page commit-history traversal. HIGH confidence.
- [GitHub Community Discussion #106934](https://github.com/orgs/community/discussions/106934) — verified `CommitHistoryConnection` is forward-only (no `before:`). HIGH confidence.
- Existing RepoVault code — files cited throughout (`src/lib/github-client.ts`, `src/app/api/github/commits/route.ts`, `python-agent/main.py`, `prisma/schema.prisma`, etc.). HIGH confidence — read directly.

---

*Architecture research for: GitGowen v0.1 commit graph feature inside RepoVault (v1.2 milestone)*
*Researched: 2026-04-18*
