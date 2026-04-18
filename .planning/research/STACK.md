# Stack Research — GitGowen v0.1

**Domain:** Git commit-graph visualization feature (canvas/WebGL) inside an existing Next.js 15 + Prisma + SQLite + Python-agent app
**Researched:** 2026-04-18
**Confidence:** HIGH on versions & compatibility; MEDIUM on DAG-layout library choice (driven by performance data, not ecosystem consensus)

---

## TL;DR — The Six Picks

| Question | Recommendation | Version | Confidence |
|---|---|---|---|
| DAG layout algorithm | **Hand-rolled pure-TS** (topo-sort + column/lane assignment, pvigier-style) | n/a | HIGH (evidence-driven) |
| Pixi.js | **`pixi.js`** directly | `^8.13.0` (latest 8.16.x in April 2026) | HIGH |
| Pixi React bindings | **`@pixi/react`** inside a client-only dynamic import wrapper | `^8.0.5` | HIGH |
| Pan/zoom viewport | **`pixi-viewport`** | `^6.x` (pixi v8-compatible line) | HIGH |
| GitHub GraphQL client | **`@octokit/graphql`** + **`@octokit/plugin-paginate-graphql`** | `@octokit/graphql@^8`, plugin `^5` | HIGH |
| Background sync worker | **Custom SQLite-backed queue** in a Node child process, started via `instrumentation.ts` in dev and a sibling `tsx` script in prod (`npm start`) | n/a | HIGH |
| Prisma commit-parent edges | **Explicit self-referenced M-N** join table (`CommitParent { childSha, parentSha, order }`) with composite PK | n/a | HIGH |

No new runtime services (no Redis, no Postgres, no Bun). Everything runs in the existing Node + SQLite process model.

---

## Core Technologies (NEW additions only)

| Technology | Version | Purpose | Why Recommended |
|---|---|---|---|
| `pixi.js` | `^8.13.0` | WebGL/WebGPU renderer for the commit graph canvas | Actively maintained through 2026 (v8.16 April 2026). WebGPU support, text-caching improvements (v8.13), culling API built-in. The de-facto choice for high-density 2D canvases in the JS ecosystem. |
| `@pixi/react` | `^8.0.5` | Declarative React bindings for Pixi scene graph | Designed explicitly for React 19 (which Next.js 15 App Router ships). Only stable binding maintained by the PixiJS team. The `extend` API keeps bundles small — only the Pixi primitives you register get imported. |
| `pixi-viewport` | `^6.x` (pixi-v8 line) | Drag-pan, pinch/wheel-zoom, deceleration, clamping, snap-to | Officially hosted under `pixijs-userland/`. Migrated to TypeScript, supports Pixi v8's new event system. Rolling your own pan/zoom at 2k+ sprites means reimplementing momentum, pinch, clamp, and touch correctly — not worth it for v0.1. |
| `@octokit/graphql` | `^8.x` | Typed GitHub GraphQL client that reuses the existing NextAuth GitHub token | Official first-party client. TypeScript types for the full schema. Integrates cleanly with your existing `@octokit/rest` ETag setup (same auth plumbing). |
| `@octokit/plugin-paginate-graphql` | `^5.x` | Auto-paginates `$cursor` queries to `hasNextPage: false` | Exactly fits the CommitHistoryConnection use case (single connection, forward cursor, no nested pagination — which is the one thing this plugin can't do anyway). Reduces sync-worker code by ~50 lines. |

---

## Supporting Libraries

| Library | Version | Purpose | When to Use |
|---|---|---|---|
| `@pixi-essentials/cull` | `^2.x` | Spatial-hash culler that outperforms Pixi's built-in `cullable` flag at 1k+ sprites | If profiling shows >16ms per frame on repos with >2k commits — drop-in replacement for the default culler. Don't add up front; add only if the built-in `cullable: true` is insufficient. |
| `better-sqlite3` (**already present via Prisma**) | — | Direct SQL access for the sync queue (bypassing Prisma for tight transactional loops) | Use for the job-queue claim loop via `BEGIN IMMEDIATE` transactions. Prisma's query engine adds overhead you don't want in a tight polling loop. |
| `p-queue` | `^8.x` | In-process concurrency limiter for GitHub API calls | Use inside the sync worker to cap concurrent GraphQL calls at 2–4 to stay well under the 5000-point/hour rate limit and the 2000-point/minute cap. |
| `@octokit/auth-token` | `^5.x` | Wraps the NextAuth session token for Octokit | Already implicitly used by existing `@octokit/rest` client — make sure the new GraphQL client uses the same token source. |

**Not adding:**
- No new state manager (Zustand already present).
- No new fetch layer on the client (react-query already present — the graph page hits your own `/api/graph/[owner]/[name]` route which reads Prisma).
- No new AI SDK (Python agent already exists; the v0.1 classifier is a new endpoint on the existing agent, not a new dependency).

---

## Development Tools

| Tool | Purpose | Notes |
|---|---|---|
| Prisma migrate | Apply the new Commit/Branch/Tag/PullRequest/Ref migrations | Use `prisma migrate dev --name add_commit_graph` to keep history auditable. Pre-existing setup. |
| `tsx` | Run the sync-worker process in prod | Already in the project for Python agent tooling; reuse. Spawn via `npm start` alongside `next start`, or `concurrently` if preferred. |
| Pixi devtools browser extension | Inspect scene graph during debugging | Chrome extension from PixiJS team — invaluable for visually verifying culling and lane layout. |

---

## Installation

```bash
# Core rendering
npm install pixi.js@^8.13.0 @pixi/react@^8.0.5 pixi-viewport@^6

# GitHub GraphQL (adding to existing @octokit/rest install)
npm install @octokit/graphql@^8 @octokit/plugin-paginate-graphql@^5

# Concurrency
npm install p-queue@^8

# Optional — only if default culling is insufficient at 2k+ commits
# npm install @pixi-essentials/cull@^2
```

No new dev dependencies required — existing TypeScript, Prisma, and tsx tooling covers everything.

---

## Deep-Dive: Why Each Pick

### 1. DAG layout — Hand-rolled, NOT d3-dag or @gitgraph/core

This is the most consequential decision and the one that departs from the "popular library" path.

**Rejected: `@gitgraph/core`** — The maintainer **archived** `nicoespeon/gitgraph.js` and explicitly redirects users to Mermaid.js. Not maintained. Also never supported arbitrary DAGs with true multi-parent merge rendering at scale — it was designed for tutorial-sized graphs.

**Rejected: `d3-dag`** — Actively maintained and TypeScript-first, but the sugiyama layout takes ~5 minutes on 900 nodes / 1600 edges and freezes the browser above ~0.5k nodes / 1.5k edges (per the project's own issue #68). GitGowen's stated goal is 2k+ commits smoothly — d3-dag is a **non-starter** at this scale. d3-dag solves a harder problem than a git commit graph needs (it minimizes edge crossings globally via ILP); a git-specific layout can exploit the fact that commits are already nearly topologically ordered by time.

**Rejected: `dagre`** — Similar performance profile to d3-dag; designed for general directed-graph layout with long-horizontal-chain heuristics that produce ugly git graphs (branches drift sideways instead of occupying stable lanes).

**Recommended: pure-TS, pvigier-style algorithm** — Pierre Vigier's "Commit Graph Drawing Algorithms" blog post describes the exact algorithm used by Gitamine, GitKraken, and similar clients. Three phases:
1. **Topological sort** of commits (DFS; O(V+E))
2. **Column/lane assignment** — walk commits newest-first, assign each to the leftmost free column; reuse columns when a branch ends (parent assigned) (O(V) given lane-reuse data structure)
3. **Edge routing** — straight lines between parent/child rows, with "kink" at the column-change row for merges

This is **~200–400 LOC of pure TypeScript**, runs in single-digit milliseconds for 10k commits, produces the visually-stable lanes users expect from git tooling, and — critically — it's trivially re-runnable incrementally when the sync worker appends new commits. No third-party-library dependency to audit.

**Decision rule:** If v0.4 adds a global multi-repo swim-lane view with >20k nodes and cross-repo edges, re-evaluate — but v0.1 is single-repo and the hand-rolled algorithm is the right tool.

### 2. Pixi.js v8 direct — not `@pixi/react` exclusively

Use `@pixi/react` for **structural** components (Stage setup, scene root) but drop to imperative Pixi API for the **hot path** (commit dots, lane lines). Reason: React reconciliation at 2k+ mount/unmount per viewport change kills the 60fps budget. The pattern is:

```tsx
// PixiStage.tsx — 'use client'
import dynamic from 'next/dynamic';
const Graph = dynamic(() => import('./GraphCanvas'), { ssr: false });
```

```tsx
// GraphCanvas.tsx — 'use client'
// Use @pixi/react Application + extend() at top level,
// then manage the commit-dot Container's children imperatively
// with app.stage.addChild/removeChild inside a useEffect driven by viewport bounds.
```

**Next.js 15 / RSC caveat:** Pixi touches `window` and `document` at import time. It cannot be imported from a Server Component or during SSR. The mandatory pattern is a `'use client'` wrapper that itself uses `next/dynamic(..., { ssr: false })` — Next.js 15 disallows `ssr: false` in Server Components, so the `ssr: false` must live inside a client-component file. This is a one-time setup cost (~10 lines).

**React 19 compatibility status:** `@pixi/react` v8 was rebuilt from scratch explicitly for React 19 (see the v8 launch announcement). The old compatibility issue #551 was filed against v7 on v8-beta; the v8.0.x stable line (Dec 2025 release) works in React 19. Verify on install with a smoke test — if you hit a reconciler error, pin to React 19's latest stable (not RC).

### 3. `@octokit/graphql` over `graphql-request` or hand-rolled

**Rejected: hand-rolled `fetch`** — You'll reimplement auth header injection, rate-limit retry, secondary rate-limit backoff, and cursor pagination. All of which are already solved by Octokit and battle-tested against GitHub's actual edge cases.

**Rejected: `graphql-request`** — Generic GraphQL client with no GitHub-specific handling. You'd still need to layer Octokit-auth and pagination on top. Octokit already wraps graphql-request-equivalent functionality plus GitHub-specific things.

**Recommended: `@octokit/graphql` + paginate plugin** — The paginate plugin handles exactly the commit-history pattern:

```ts
import { Octokit } from "@octokit/core";
import { paginateGraphQL } from "@octokit/plugin-paginate-graphql";
const MyOctokit = Octokit.plugin(paginateGraphQL);
const octokit = new MyOctokit({ auth: session.accessToken });

const { repository } = await octokit.graphql.paginate<CommitQuery>(`
  query($owner: String!, $name: String!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef {
        target {
          ... on Commit {
            history(first: 100, after: $cursor) {
              pageInfo { hasNextPage endCursor }
              nodes { oid messageHeadline author { name email date } parents(first: 5) { nodes { oid } } }
            }
          }
        }
      }
    }
  }
`, { owner, name });
```

**Pagination limitation to know:** The plugin cannot paginate nested connections. GitGowen needs commits (single connection) and, separately, branches (single connection) and tags (single connection). Run these as separate paginated queries — do NOT try to fetch branches-with-their-commits in one nested query.

**Rate-limit math:** GraphQL charges ~1 point per 100 nodes. 2k commits = 20 queries = ~20 points. A full sync of a large repo is cheap. 5000 points/hour budget easily covers many-repo sync plus UI browsing. Cap concurrent queries to 2–4 via `p-queue` to stay well under the 2000-point/minute secondary limit.

### 4. Background sync worker — Custom SQLite-backed queue

**Rejected: BullMQ** — Requires Redis. Violates the "local-only, no external services" constraint.

**Rejected: `pg-boss`, `graphile-worker`** — Both require Postgres. Same constraint.

**Rejected: Inngest, Trigger.dev** — Hosted services requiring network + account. Same constraint.

**Rejected: `sidequest.js` with SQLite backend** — The `@sidequest/sqlite-backend` project is real, but the Sidequest FAQ explicitly warns that SQLite is "great for development... [but] when Sidequest runs with concurrency above 1 or across multiple processes, SQLite can start failing with SQLITE_BUSY" and recommends `maxConcurrency: 1` plus a dedicated queue DB file. For a local-only one-user app, this is actually acceptable — but you'd be paying for a full framework (dashboard, multi-backend support, retry policies, DLQ) when your needs are "poll GitHub for a repo every 30 minutes." The overhead exceeds the value.

**Rejected: `bunqueue`** — Requires Bun runtime. Project runs on Node.

**Rejected: Pointguard** — Requires Postgres. Not SQLite-ready.

**Recommended: purpose-built ~150-LOC SQLite queue** — A `SyncJob` Prisma table with `{ id, repoId, type (full|incremental), status, scheduledFor, attempts, lastError }` plus a worker loop that:
1. Runs as a separate Node process started via `tsx sync-worker.ts` alongside `next start`.
2. Polls every few seconds with `BEGIN IMMEDIATE; SELECT … WHERE status='queued' AND scheduledFor <= now LIMIT 1; UPDATE … SET status='running' …; COMMIT` — SQLite's `IMMEDIATE` transaction provides the needed "claim-one-job" atomicity without any SKIP LOCKED.
3. Uses `p-queue({ concurrency: 2 })` to cap simultaneous GitHub calls within a single job.
4. Writes commits in batched `prisma.$transaction` chunks of 500.

**Dev workflow:** In dev, start the worker from `instrumentation.ts` via `register()` detecting `process.env.NEXT_RUNTIME === 'nodejs'` and spawning a child process (do NOT run the poll loop in-process with the Next.js server — hot reload will leak timers). In prod, `package.json` script: `"start": "concurrently 'next start' 'tsx sync-worker.ts'"`.

**Why this wins:** Zero new dependencies, the job table is inspectable with any SQLite viewer, retries and backoff are trivial to add, and the whole thing is ~150 LOC you fully understand. For a local-only personal app, framework-level job-queue tooling is over-engineered.

### 5. Prisma schema — Explicit self-M-N for commit parents

Git commits have 1–N parents (N=0 for root, N=1 normal, N=2 merge, N>2 octopus). The question is how to model this.

**Rejected: JSON array of parent SHAs on Commit** — Non-queryable. Can't `WHERE` on "commits where parent is X" without full-table JSON parsing. Breaks referential integrity. Prisma SQLite doesn't have strong JSON operators.

**Rejected: closure table** — Closure tables store every (ancestor, descendant) pair across the whole graph. For 2k commits the closure table is ~O(V²) = millions of rows. Overkill for what GitGowen actually queries (direct parents for lane layout, not arbitrary ancestry). Also, Prisma does not natively support closure tables (issue #4657) — you'd maintain it in raw SQL.

**Recommended: explicit self-referenced M-N join table**

```prisma
model Commit {
  sha             String         @id
  repoId          String
  authorName      String
  authorEmail     String
  authorDate      DateTime
  committerDate   DateTime
  messageHeadline String
  messageBody     String?
  // ... other fields

  repo            Repo           @relation(fields: [repoId], references: [id])
  parents         CommitParent[] @relation("child")
  children        CommitParent[] @relation("parent")

  // AI classification (nullable — populated async by Python agent)
  aiType          String?        // feat|fix|refactor|...
  aiDomainTags    String?        // JSON array, freeform
  aiExplanation   String?        // only if enableAiExplanations
  aiClassifiedAt  DateTime?

  @@index([repoId, committerDate])
  @@index([repoId, authorDate])
}

model CommitParent {
  childSha  String
  parentSha String
  order     Int     // 0 = first parent (mainline), 1 = merged-in branch

  child     Commit  @relation("child",  fields: [childSha],  references: [sha], onDelete: Cascade)
  parent    Commit  @relation("parent", fields: [parentSha], references: [sha], onDelete: Cascade)

  @@id([childSha, parentSha])
  @@index([parentSha])
}
```

**Why `order` matters:** Git distinguishes first-parent (trunk) from merged-in parents. The lane layout depends on this. Don't lose it.

**Why explicit (not implicit) M-N:** You need (a) the `order` column to distinguish first parent, (b) the ability to bulk-upsert edges in the sync worker efficiently via `createMany({ skipDuplicates: true })`, which only works on explicit join tables, and (c) `onDelete: Cascade` to clean up edges when pruning commits.

**Branch/Tag/Ref/PR schema:** Straightforward — standard one-to-many from `Repo` with `@@unique([repoId, name])`. PRs link to head/base commits via FK on `Commit.sha`. Nothing exotic needed.

**SQLite-specific:** Ensure WAL mode is enabled (it usually is with better-sqlite3 by default) so the sync worker writes don't block the Next.js read queries. Verify with `PRAGMA journal_mode=WAL`.

### 6. Pan/zoom — `pixi-viewport`, not roll-your-own

Correct pinch gesture handling, wheel-zoom with cursor anchoring, touch momentum, clamping-with-bounce, and follow-target all need careful implementation and testing across devices. `pixi-viewport` is ~2 years old, TypeScript-native, lives under `pixijs-userland/` (de-facto blessed). ~10k GitHub stars. Supports Pixi v8's new event system. Zero reason to reinvent.

**Integration note:** Construct the viewport at Stage mount, pass `app.renderer.events` as the event manager (new v8 API), and make your commit-dot container a child of `viewport`, not directly of `stage`.

---

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|---|---|---|
| Hand-rolled lane layout | `d3-dag` | Never for v0.1 (freezes browser at target scale). Reconsider if v0.4 adds a separate small-DAG feature where layout quality > speed. |
| Hand-rolled lane layout | `dagre` | Never for commit graphs — produces sideways-drifting layouts that don't look like git. Fine for generic org-chart/pipeline DAGs. |
| `pixi.js` direct | `konva.js` | If you didn't need WebGL/WebGPU perf, Konva has a nicer DX. But at 2k commits you do need GPU. |
| `pixi.js` direct | `three.js` | Overkill — 3D engine for a 2D use case. More bundle, more concepts. |
| `pixi.js` + `@pixi/react` | Raw Canvas2D | Works up to ~500 commits smoothly. Breaks beyond. Not a viable path for v0.1's target. |
| Custom SQLite queue | Sidequest.js + `@sidequest/sqlite-backend` | If you later want a visual dashboard of sync jobs and multi-queue/priority features. For a single-user local app, overkill. |
| Custom SQLite queue | `bunqueue` | If you migrate the whole app to Bun runtime. Not recommended just for this feature. |
| `@octokit/graphql` | `graphql-request` + manual auth | Never — you lose GitHub-specific auth/retry/error-type integration for no gain. |
| `@octokit/graphql` | Hand-rolled `fetch` | Never — reimplementing rate-limit handling and cursor pagination is a net-negative ROI. |
| Explicit M-N `CommitParent` | JSON parents array on Commit | Never — breaks query-ability and referential integrity. |
| Explicit M-N `CommitParent` | Closure table | If you later add "show all ancestors of commit X in a separate UI" as a first-class feature. Overkill for v0.1. |
| `pixi-viewport` | Custom pan/zoom | If you specifically need exotic camera behavior (split-screen, multi-camera) not supported by the viewport library. Not GitGowen's case. |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|---|---|---|
| `@gitgraph/core` / `gitgraph.js` | **Archived by its maintainer**, who redirects users to Mermaid.js. Also never scaled to thousands of commits. | Hand-rolled pvigier-style layout. |
| `d3-dag` at scale | Documented browser freeze above ~0.5k nodes / 1.5k edges. Solves a harder problem than git graphs need. | Hand-rolled pvigier-style layout. |
| Mermaid.js for git graphs | Not interactive, no pan/zoom, static SVG — no path to 2k nodes + WebGL. | `pixi.js`. |
| BullMQ / Redis-based queues | Requires Redis. Violates the no-external-services constraint. | Custom SQLite queue (~150 LOC). |
| `pg-boss` / `graphile-worker` | Require Postgres. | Custom SQLite queue. |
| Inngest / Trigger.dev | Hosted services requiring network + account. | Custom SQLite queue. |
| Pre-v8 `@pixi/react` (v7.x) | Built on React 18 APIs that break in React 19. | `@pixi/react@^8.0.5`. |
| Importing `pixi.js` from a Server Component or shared layout | `window` reference at import time — SSR crash. | `'use client'` + `next/dynamic(..., { ssr: false })` wrapper. |
| Polling loop inside the Next.js server process | Hot-reload timer leaks in dev, blocks request handling in prod. | Separate `tsx sync-worker.ts` child process. |
| JSON array of parent SHAs on `Commit` | Non-queryable, no FK integrity, forces full-scan for ancestry queries. | Explicit `CommitParent` M-N join with `order` column. |
| Nested pagination in one GraphQL query | `@octokit/plugin-paginate-graphql` doesn't support it; will silently truncate. | Multiple separate paginated queries (commits, branches, tags). |
| Running `@octokit/rest` and `@octokit/graphql` with separate auth plumbing | Drift risk on token refresh, duplicated ETag logic. | Single Octokit instance with both REST and GraphQL-paginate plugins registered. |

---

## Stack Patterns by Variant

**If the graph consistently exceeds 5k commits per repo:**
- Add `@pixi-essentials/cull` for spatial-hash culling (drop-in replacement).
- Consider rendering only the visible row-range from Prisma on scroll (server-side windowing) instead of loading all commits at once.
- Profile first — Pixi's built-in `cullable: true` is often enough.

**If you want visual job-queue inspection during development:**
- Add a minimal admin route at `/admin/sync` that shows the `SyncJob` table. ~50 LOC of a plain Next.js page with Prisma. No new dependency.

**If the AI classifier latency becomes a bottleneck:**
- Classification is async from graph rendering — render the graph immediately with unclassified commits (neutral color), then patch commit rows with labels as the Python agent responds. Uses existing react-query invalidation.

**If the user enables `enableAiExplanations`:**
- Stream explanations on-demand per commit (when user clicks a dot), not in batch during sync. Massive token-cost saving.

---

## Version Compatibility

| Package A | Compatible With | Notes |
|---|---|---|
| `pixi.js@^8.13` | `@pixi/react@^8.0.5` | `@pixi/react` peer-deps on `pixi.js@^8`. Pin both to `^8` range. |
| `@pixi/react@^8.0.5` | `react@^19` | v8 was **rebuilt exclusively for React 19**. Do NOT use `@pixi/react@^7` with Next.js 15 / React 19. |
| `pixi-viewport@^6` | `pixi.js@^8` | v6 is the first line to support Pixi v8 events. Older v5 is for pixi v7. |
| `@octokit/graphql@^8` | `@octokit/core@^6`, `@octokit/plugin-paginate-graphql@^5` | All on the same major-version wave. If existing `@octokit/rest` is v20+, they coexist cleanly. |
| Next.js 15 App Router | React 19 | Required. React 18 + App Router is deprecated on Next.js 15. |
| Prisma `^5` (or `^6` if upgraded) | SQLite with WAL | Explicit self-M-N and `onDelete: Cascade` supported in both. Composite PK via `@@id` supported. |
| `pixi.js@^8` | Next.js 15 App Router | Requires `'use client'` + `next/dynamic({ ssr: false })` wrapper. Cannot be imported in Server Components or shared layouts. |

---

## Integration Points with Existing Stack

| Existing piece | How GitGowen v0.1 uses it |
|---|---|
| **NextAuth GitHub OAuth token** | Reused for `@octokit/graphql` — same auth instance as existing `@octokit/rest`. Register `paginateGraphQL` plugin on the shared Octokit factory. |
| **ETag caching layer** on existing GitHub REST calls | Does NOT apply to GraphQL (GraphQL doesn't use ETags). Use `Repo.lastCommitSha + lastSyncAt` on the repo row as the staleness oracle instead. Incremental sync uses GraphQL `since: ISO8601` filter. |
| **Prisma + SQLite** | Add the 5 new tables via `prisma migrate dev`. Keep existing WAL mode. |
| **Python AI Scout agent** | Add one new endpoint `POST /classify-commits` that accepts batched `{sha, messageHeadline, messageBody, filesChanged?}` and returns `{sha, type, domainTags[], explanation?}`. Sync worker calls this in batches of 20 after commits are persisted. |
| **Zustand** | Graph view state (selected commit, filter toggles, viewport position) goes in a new slice. No new state library. |
| **react-query** | Fetches `/api/graph/[owner]/[name]` (Prisma-backed), invalidates on sync-worker completion events (EventSource or periodic refetch). |
| **Shiki** | Reused in the commit-detail panel to highlight the diff when user clicks a commit dot. No new syntax highlighter. |

---

## Sources

### Official docs (HIGH confidence)

- [PixiJS v8 release notes blog](https://pixijs.com/blog/pixi-v8-launches) — v8 architecture, React 19 alignment
- [PixiJS v8.13.0 update](https://pixijs.com/blog/8.13.0) — latest stable capabilities as of April 2026
- [@pixi/react v8 launch announcement](https://pixijs.com/blog/pixi-react-v8-live) — confirms v8 is React 19-only by design
- [pixi-viewport GitHub](https://github.com/pixijs-userland/pixi-viewport) — v8 compatibility confirmed, TypeScript native
- [Next.js dynamic imports / lazy loading guide](https://nextjs.org/docs/app/guides/lazy-loading) — `ssr: false` restriction in Server Components
- [Next.js instrumentation.ts](https://nextjs.org/docs/app/guides/instrumentation) — stabilized in 15, correct hook for worker-process boot
- [@octokit/plugin-paginate-graphql README](https://github.com/octokit/plugin-paginate-graphql.js) — single-resource pagination confirmed, nested is unsupported
- [GitHub GraphQL rate limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api) — 5000 points/hour, 2000/minute cap, first/after required
- [GitHub GraphQL pagination guide](https://docs.github.com/en/graphql/guides/using-pagination-in-the-graphql-api) — CommitHistoryConnection forward-only
- [Prisma self-relations docs](https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/self-relations) — explicit M-N pattern
- [Prisma many-to-many docs](https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/many-to-many-relations) — when explicit vs implicit, `createMany` semantics

### Performance / benchmarks (MEDIUM–HIGH confidence, corroborated)

- [d3-dag sugiyama slow at scale, issue #68](https://github.com/erikbrinkman/d3-dag/issues/68) — primary evidence for rejecting d3-dag at 2k+ nodes
- [PixiJS performance tips v8](https://pixijs.com/8.x/guides/concepts/performance-tips) — culling, batching guidance
- [PixiJS large-scene discussion #10521](https://github.com/pixijs/pixijs/discussions/10521) — thousands-of-sprites recommendations
- [Sidequest.js FAQ on SQLite concurrency](https://docs.sidequestjs.com/faq) — SQLITE_BUSY warning at concurrency > 1

### Algorithms / design (MEDIUM confidence — one primary source)

- [pvigier, "Commit Graph Drawing Algorithms"](https://pvigier.github.io/2019/05/06/commit-graph-drawing-algorithms.html) — the reference for the hand-rolled layout approach

### Ecosystem signals (MEDIUM confidence)

- [gitgraph.js archived](https://github.com/nicoespeon/gitgraph.js/) — maintainer redirect to Mermaid confirms abandonment
- [@pixi/react releases](https://github.com/pixijs/pixi-react/releases) — v8.0.5 December 2025 stable confirmed
- [Next.js 15 dynamic import SSR discussion](https://github.com/vercel/next.js/discussions/72236) — reinforces client-wrapper pattern
- [Prisma closure-table support issue #4657](https://github.com/prisma/prisma/issues/4657) — confirms closure tables are not natively supported

### Lower-confidence background (LOW — not load-bearing for decisions)

- [DEV: SQLite job queue 32x faster than BullMQ](https://dev.to/egeominotti/i-built-a-job-queue-thats-32x-faster-than-bullmq-no-redis-required-1n5g) — directional only; the decision to roll a queue isn't based on benchmark claims
- [JasonGorman, SQLite background job system](https://jasongorman.uk/writing/sqlite-background-job-system/) — pattern inspiration

---

## Gaps / Open Questions for Later Phases

1. **WebGPU vs WebGL in Pixi 8.** Pixi 8 supports both; WebGPU is faster but browser-support edge cases exist. v0.1 should default to WebGL (set `preference: 'webgl'`) and expose WebGPU as an opt-in setting in a later polish phase.
2. **Incremental sync staleness window.** How often to incremental-sync each repo (on tab open? every 30min? on-demand button?) is a product decision, not a stack decision — flag for the roadmap, not for this research doc.
3. **AI classifier prompt design.** Out of scope for stack research — the Python agent already exists; prompting is a feature-level concern.

---

*Stack research for: GitGowen v0.1 commit-graph feature inside RepoVault*
*Researched: 2026-04-18*
