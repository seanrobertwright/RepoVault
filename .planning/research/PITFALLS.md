# Pitfalls Research — GitGowen v0.1

**Domain:** Per-repo commit graph feature inside RepoVault (Next.js 15 + Prisma/SQLite + Python AI agent + Pixi.js canvas + GitHub GraphQL)
**Researched:** 2026-04-18
**Confidence:** HIGH (Context7/official docs on Pixi.js v8, SQLite WAL, Prisma, GitHub GraphQL; MEDIUM for Pixi+Next 15 HMR specifics)

**Phase legend (referenced throughout):**
- **Phase A** — Data layer (Prisma schema additions, GraphQL sync worker, ETag/rate-limit integration)
- **Phase B** — AI classifier (Python agent integration, caching, async queue)
- **Phase C** — DAG layout (topological lanes, deterministic ordering)
- **Phase D** — Per-repo graph UI (Pixi.js canvas, `/repo/[owner]/[name]/graph` route, pan/zoom, loading states)

---

## Critical Pitfalls

### Pitfall 1: GraphQL point budget exhaustion on commit history

**What goes wrong:**
First-sync of a 10k-commit repo via GraphQL burns through the 5,000-point/hour budget in minutes. The query `repository.ref.target.history` costs ~1 point per 100 nodes, but the **real cost explosion** comes from requesting nested connections on each commit (`parents(first:10) { nodes { oid } }`, `author.user { avatarUrl, login }`, `associatedPullRequests(first:1)`). With nested connections, cost scales as `(first:outer) × (first:inner)` and a naive query easily costs 50+ points per 100 commits. Result: 10k commits = 5000+ points = budget drained mid-sync, leaving the DAG half-populated.

Secondary trap: the **secondary rate limit** of 2,000 points per minute kicks in well before the hourly limit — batched parallel queries crash into it silently (response is 200 OK with partial data, not a 429).

**Why it happens:**
GraphQL "feels free" compared to REST (one query returns the whole object graph), so developers over-nest. The cost formula isn't visible in the response by default — you have to explicitly request `rateLimit { cost, remaining, nodeCount }` in every query to see it. REST's 5000 req/hr feels scarier, but REST's commit endpoint actually returns up to 100 commits with embedded author + parent SHA for 1 request — cheaper in practice than a poorly-shaped GraphQL query.

**How to avoid:**
1. **Always include `rateLimit { cost, remaining, resetAt, nodeCount }` in every GraphQL query** — log it, assert cost < 10 before deploying.
2. **For initial sync of large repos, use the REST commit list endpoint** (`GET /repos/{owner}/{repo}/commits?per_page=100`) — 100 commits per request, author embedded, costs 1 of 5000 req/hr. 10k commits = 100 REST calls = 2% of budget.
3. **Use GraphQL only for enrichment** (PR association, check status, reviews) on commits the user actually scrolls to — lazy-enrich in viewport.
4. **Request `first: 100` max on connections, paginate with cursor** (`after: $endCursor`).
5. **Throttle to stay under 2k pts/min** — the existing `cachedGitHubFetch` tracks `x-ratelimit-remaining`; extend it to expose `x-ratelimit-used` for the secondary burst detector.
6. **Prefer `associatedPullRequests(first:1)` over listing all** — most commits have 0 or 1 PR; `first:10` is wasted budget.

**Warning signs:**
- `rateLimit.remaining` drops >50 points per 100-commit batch
- Sync job logs show partial completion before timeout
- Users report "graph stops at commit X" consistently
- 200 responses with `data: null` or missing fields (secondary limit silent failure)

**Phase to address:** **Phase A** — every GraphQL query must log cost before the PR is mergeable; REST-for-bulk/GraphQL-for-enrichment split is the core sync architecture.

---

### Pitfall 2: Force-push orphans stale commits in local DB

**What goes wrong:**
User force-pushes to `main` (common after `git rebase -i`, squash merges already done by GitHub sometimes leave dangling refs). The previously-synced commits `abc123..def456` are no longer reachable from any ref, but they still exist in `Commit` rows pointing to `Branch.head = abc123`. Next sync fetches `main` and sees the new tip but doesn't know the old commits are dead. DAG renders both the old chain and the new chain as parallel branches, showing "ghost commits" users can't see on GitHub. Worse: if a commit SHA is reused (rare but possible with cherry-pick + rebase), you get corrupt parent edges.

**Why it happens:**
- Sync worker fetches `ref.target.history` (walks from head) — it sees what IS reachable, not what ISN'T anymore.
- Developers assume "immutable SHAs mean immutable history" — but **reachability** is mutable.
- GitHub's GraphQL doesn't notify you that commits became unreachable; you'd have to diff the old set against the new walk.

**How to avoid:**
1. **Store `lastSyncedTipSha` per branch.** On next sync: walk from the current tip until you hit `lastSyncedTipSha` OR a commit you already have. If you hit `lastSyncedTipSha`, append-only sync. If you walk past it and run out of commits, the old tip was force-pushed away — mark all commits reachable-only-from the old tip as `unreachable = true` and hide them in the DAG.
2. **Do periodic reachability reconciliation** (e.g., daily or on explicit user "Refresh"): walk all refs, mark any `Commit` row not reached as `unreachable`. Don't delete — user may want to see "recently rewritten" history via a toggle.
3. **Use `Commit.sha` as the primary key, never a synthetic id** — so `upsert` on resync is idempotent and parent edges stay consistent.
4. **On the DAG layout, filter `unreachable = true` by default** with a "Show rewritten history" toggle.

**Warning signs:**
- DAG shows branches floating with no merge into main
- Commit count in local DB > commit count on GitHub for the same branch
- Users report "I don't see this commit on GitHub"

**Phase to address:** **Phase A** (reachability tracking in schema + sync logic) and **Phase D** (UI toggle for hidden/rewritten commits).

---

### Pitfall 3: Pixi Application leaks WebGL contexts across Next.js Fast Refresh

**What goes wrong:**
Every time a developer edits the graph component, Next.js Fast Refresh re-mounts it. Without explicit cleanup, each mount calls `new PIXI.Application()` which allocates a fresh WebGL context. Browsers cap WebGL contexts at ~16 (Chrome desktop, fewer on iPad Safari). After ~10 saves the console spams `WARNING: Too many active WebGL contexts. Oldest context will be lost.` and eventually the canvas goes black or the tab crashes. This also happens in production if the user navigates in/out of the graph tab.

**Why it happens:**
- `useEffect(() => { const app = new PIXI.Application(); ... }, [])` without a cleanup returning `app.destroy(true, {children:true,texture:true})` leaves the GL context alive after React unmounts.
- `app.destroy()` with wrong options leaves textures + graphics buffers, causing Chromium heap to grow per HMR cycle.
- Pixi v8's `Application` is async (`await app.init()`) — if the component unmounts during init, the cleanup runs before the app is created, then init completes and leaks.
- Strict Mode double-renders in dev — mount → unmount → mount in same frame. Without race-guarding, you create two apps and destroy only one.

**How to avoid:**
1. **Dynamic import with `ssr: false`**:
   ```tsx
   const CommitGraph = dynamic(() => import('./CommitGraph'), { ssr: false });
   ```
2. **Use an AbortController pattern for async init** to handle unmount-during-init:
   ```tsx
   useEffect(() => {
     let cancelled = false;
     let app: PIXI.Application | null = null;
     (async () => {
       const instance = new PIXI.Application();
       await instance.init({ canvas: canvasRef.current!, ... });
       if (cancelled) { instance.destroy(true, {children:true, texture:true, textureSource:true}); return; }
       app = instance;
     })();
     return () => {
       cancelled = true;
       app?.destroy(true, { children: true, texture: true, textureSource: true });
     };
   }, []);
   ```
3. **Always pass the full destroy options:** `destroy(true, { children: true, texture: true, textureSource: true })` — the default destroys the app but leaks textures.
4. **Avoid `PIXI.Graphics.clear()` + redraw pattern in v8** — known memory leak regression (#11550). Instead, destroy and recreate the Graphics, or use sprites from a pre-rendered texture atlas.
5. **Pin a Pixi version where the Graphics leak is fixed** (check changelog at install time; as of research, issue #11550 is open — prefer sprite-based node rendering over Graphics for the commit dots).

**Warning signs:**
- Chrome DevTools → Memory tab shows heap growing monotonically across HMR saves
- Console warning "Too many active WebGL contexts"
- Canvas goes black after ~10 dev-mode saves
- `chrome://gpu` shows many context entries

**Phase to address:** **Phase D** — must be in the first canvas-mount PR, retrofitting after other features land is painful.

---

### Pitfall 4: Naive DAG layout is non-deterministic → graph "flickers" on every resync

**What goes wrong:**
Layout algorithm takes a topologically sorted list of commits and assigns `(x, y)` positions. If the topo sort is stable-but-input-order-sensitive, and the input order changes between syncs (e.g., GraphQL returns commits in slightly different order, or a new batch is appended), the lane assignment for an unchanged commit flips from lane 2 to lane 5. User resyncs and the entire graph rearranges visually even though git history is the same. Users interpret this as "bugs" and lose trust.

Related: Kahn's algorithm picks ANY node with in-degree 0 next. Without a tiebreaker, output depends on hash map iteration order (which in JavaScript is insertion order, but insertion order depends on sync order).

**Why it happens:**
- Generic topological sort algorithms don't guarantee stability across runs with different insertion orders.
- Lane assignment ("swim lanes") typically uses a greedy first-available-lane approach that's sensitive to node processing order.
- Developers test on one snapshot and don't notice the instability until a user resyncs.

**How to avoid:**
1. **Deterministic tiebreaker in topo sort:** when multiple commits have in-degree 0, sort by `(committerDate DESC, sha ASC)`. Both are stable across runs.
2. **Stable lane assignment:** process commits in strict topological+tiebreaker order; when assigning a lane, prefer the lane the commit's first parent was on (walk-the-trunk heuristic, matches GitKraken's visual style).
3. **Persist computed lane/x/y to the DB** as `CommitLayout` rows keyed by `(repoId, sha)`. On resync, only recompute layout for new/changed commits. This also avoids layout being CPU-bound on 10k commits every page load.
4. **Layout test fixture:** snapshot-test a fixed commit set (including octopus + orphan cases) and assert lane/x/y bit-identical across runs.

**Warning signs:**
- Same commit lands in a different lane between two test runs
- Visual diff between two renders of the same data shows large rearrangement
- Users report "graph looks different every time"

**Phase to address:** **Phase C** — determinism is a design requirement, not a polish item. Bake it into the algorithm spec before writing any visual code.

---

### Pitfall 5: Octopus merges (N>2 parents) crash or hide parents in visualization

**What goes wrong:**
Most DAG layout libraries and hand-rolled implementations assume binary merges — 2 parents max — because git merges are "usually" binary. Git's octopus strategy (`git merge branch1 branch2 branch3`) creates a single commit with 3+ parents. Linux kernel uses them heavily; they appear in the wild ~1% of repos but 100% of big OSS repos. Naive code either:
- Indexes `parents[0]` and `parents[1]` only, silently dropping edges for parent 3+
- Throws "cannot read property of undefined" and breaks the whole sync
- Crosses edges chaotically because the layout didn't reserve enough vertical space

**Why it happens:**
Developers write the happy-path (linear history + binary merges) first, octopus merges are an edge case they test last, and by then the layout algorithm has embedded binary assumptions.

**How to avoid:**
1. **Schema:** `CommitParent` as a separate table (`commitSha`, `parentSha`, `parentIndex INT`) — no hardcoded `parent1Sha/parent2Sha` columns.
2. **Layout:** when rendering a merge commit with N parents, draw N incoming edges; reserve `max(N, 2)` lane-width for the merge node.
3. **Test fixture must include an octopus merge** (can synthesize one: the Linux kernel has them, or use `git merge -s octopus branch-a branch-b branch-c` on a test repo).
4. **Validate at sync time:** assert `parents.length >= 1` for non-root commits; log warning if `>= 5` (extreme octopus, may need layout attention).

**Warning signs:**
- Graph shows a merge commit with fewer incoming edges than it has parents on GitHub
- Console error mentioning undefined parent
- Layout tests pass on sample repos but break on Linux/Chromium-style repos

**Phase to address:** **Phase A** (schema) and **Phase C** (layout) — both must handle N parents from day 1.

---

### Pitfall 6: Orphan branches and dangling commits invisible or crash layout

**What goes wrong:**
- **Orphan branches** (`git checkout --orphan`, e.g., gh-pages) have no common ancestor with `main`. Layout algorithms assuming a single root crash or place orphans at `y=0` overlapping main.
- **Dangling commits** referenced only by tags, PRs, or stashes (no branch) are invisible if the sync walks only `refs/heads/*`. Users see a tag pointing "nowhere" in the graph.

**Why it happens:**
- Walking from one ref at a time and unioning results misses cross-connections.
- "Single root" assumption in topo sort algorithms.
- PRs from deleted branches still have their commits on GitHub (retained for 90 days min), but the head ref no longer exists.

**How to avoid:**
1. **Sync all refs explicitly:** `refs/heads/*`, `refs/tags/*`, and GraphQL `pullRequests(states:[OPEN,MERGED]) { headRefOid }`. Union all commits reachable from any ref.
2. **Multi-root layout:** after topo sort, detect weakly-connected components; assign each component its own vertical band (orphans get their own swim lane region).
3. **Label orphans in UI:** "No common ancestor with default branch" badge so users aren't confused.
4. **PR-only commits:** store `SourceType = 'pr-head' | 'tag' | 'branch'` so UI can badge them ("PR #123 — source branch deleted").

**Warning signs:**
- `gh-pages` branch commits overlap `main` commits in the graph
- Tags point to commits not visible in the graph
- PR commits disappear after merge when source branch is deleted

**Phase to address:** **Phase A** (sync all ref types) and **Phase C** (multi-root layout) and **Phase D** (badges).

---

### Pitfall 7: Unbatched Prisma upserts cause N+1 writes and "database is locked"

**What goes wrong:**
Naive commit sync loop:
```ts
for (const commit of commits) {
  await prisma.commit.upsert({ where: { sha: commit.sha }, ... });
}
```
On SQLite, each `await` is a separate transaction → 10k fsyncs → 30+ seconds, and while it runs, every user query blocks (SQLite single-writer). Throw in `prisma.commitParent.createMany` after each commit and you get N+1. Then add a parallel user action ("open graph tab") and you get `SQLITE_BUSY: database is locked` because Prisma's default is exclusive locking, which **disables WAL**.

**Why it happens:**
- Prisma has no native batched upsert (confirmed open issue #4998; `createMany` exists but no `upsertMany`).
- Prisma defaults interact badly with WAL — Prisma uses exclusive locking mode which defeats WAL's reader-during-writer benefit (prisma-engines #4675).
- Devs see `createMany` in docs, assume it's the bulk write tool, don't realize it doesn't handle updates.

**How to avoid:**
1. **Enable WAL mode explicitly** at DB init — add `PRAGMA journal_mode=WAL;` and `PRAGMA synchronous=NORMAL;` to the connection. Verify Prisma version honors this; if not, use `$executeRawUnsafe` once on app start.
2. **For initial bulk sync, use `$executeRaw` with a single multi-row `INSERT OR REPLACE INTO Commit (...) VALUES (...), (...)`** in batches of 500. 10k rows becomes 20 transactions, not 10k.
3. **Wrap batches in `$transaction`** — one transaction, one fsync:
   ```ts
   await prisma.$transaction(
     batch.map(c => prisma.commit.upsert({ where: {sha: c.sha}, create: c, update: c }))
   );
   ```
   Not as fast as raw, but idiomatic for smaller batches (< 500).
4. **Run the sync worker on a separate connection pool** so user-facing requests don't queue behind it. With SQLite this only helps for reads (readers don't block in WAL); writes still serialize.
5. **Busy timeout:** set `PRAGMA busy_timeout=5000` so writers retry for 5s before throwing.

**Warning signs:**
- `SQLITE_BUSY: database is locked` errors in logs
- Initial sync > 2 minutes for 10k commits
- User requests time out during active sync
- `PRAGMA journal_mode` returns `delete` instead of `wal`

**Phase to address:** **Phase A** — sync worker correctness is a phase-1 requirement.

---

### Pitfall 8: AI classifier cost runaway on every sync

**What goes wrong:**
Sync worker classifies every commit on every sync. User resyncs a 10k-commit repo → 10k LLM calls → $$$ or rate-limit hit on the AI provider. Worse: flaky classification (temperature > 0) causes labels to differ between runs, user sees "feat → fix → feat" oscillation on the same commit and reports it as a bug.

**Why it happens:**
- "Classify all commits" is the simple code path; skipping already-classified ones requires explicit cache logic.
- LLM non-determinism is easy to forget — same prompt, different outputs.
- Python agent crash mid-batch leaves commits stuck with `classifying = true`, no TTL to reset them.

**How to avoid:**
1. **Classify once per commit SHA, cache forever.** Schema: `CommitClassification { sha PK, type, tags, modelVersion, classifiedAt }`. Only re-classify if `modelVersion` changed (intentional re-run) or row missing.
2. **Deterministic classification:** `temperature=0`, pin model version (`claude-opus-4-7`, not `claude-latest`). Store `modelVersion` so a future change is auditable.
3. **Async queue, not inline:** sync worker writes commits to DB immediately with `classification = null`. A separate classifier job polls for null rows, classifies in batches of 20, updates. Graph renders without classifications (shows "…" badge) and fills in progressively.
4. **Classification watchdog:** rows where `classifying = true` AND `classifyingStartedAt < now() - 5min` get reset to `classifying = false`. Prevents crash-induced stuck state.
5. **Batch the prompts:** send 20 commits in one LLM call ("classify each of the following 20 commits...") — 95% cost reduction vs 1-per-call.
6. **Cost-cap setting:** hard limit on daily classification calls; if hit, pause queue and show UI badge.

**Warning signs:**
- Same commit gets different labels between runs
- AI provider bill spikes after a big resync
- Commits stuck in "classifying…" state indefinitely
- Classifier crashes leave DB in inconsistent state

**Phase to address:** **Phase B** — cache + queue + watchdog are foundational to the classifier design.

---

### Pitfall 9: SSR/hydration mismatch from conditional canvas content

**What goes wrong:**
The graph page `/repo/[owner]/[name]/graph` is rendered as an RSC. Developer tries to fetch commits server-side and pass them to the client component. Server renders `<canvas width={800}>` with no content; client hydrates and the Pixi renderer paints — but if ANY prop differs between server and client (date formatting in a sibling component, `Math.random()` for a unique canvas id, `typeof window !== 'undefined'` branches), React 19 throws a hydration mismatch that invalidates the whole subtree. Canvas goes blank until a state update triggers a full re-render.

**Why it happens:**
- Canvas is a DOM mutation, not a React reconciliation — React doesn't know the server-rendered `<canvas>` and client-painted canvas differ.
- Date localization (`toLocaleString` without explicit locale) gives different output on server (en-US) vs client (user locale) — hydration mismatch.
- Unique IDs generated with `Math.random` or `Date.now` differ.

**How to avoid:**
1. **The graph canvas component is ALWAYS client-only:**
   ```tsx
   // page.tsx (RSC)
   const CommitGraph = dynamic(() => import('./CommitGraph'), { ssr: false, loading: () => <GraphSkeleton /> });
   ```
2. **Use `React.useId()` for stable IDs**, not `Math.random`.
3. **For dates in server-rendered headers, always pass explicit locale/timezone** or render as ISO on server and format on client in an effect.
4. **Fetch commits via client-side React Query / SWR** after mount, NOT through RSC server fetch, because commit data comes from the sync-populated SQLite which may be mid-write when the request lands. This also avoids SSR waiting on DB during long syncs.

**Warning signs:**
- "Hydration failed because the initial UI does not match" in console
- Canvas blank on first load, appears after navigation
- Different content in View Source vs live DOM

**Phase to address:** **Phase D** — set up the client/server boundary correctly on the first graph route PR.

---

### Pitfall 10: Avatar URL storm on first graph render

**What goes wrong:**
10k commits from 50 distinct authors → 10k `<img src={avatarUrl}>` tags if rendered naively. Even with only 50 unique URLs, browser fires 50 parallel HTTP requests to `avatars.githubusercontent.com`. That CDN is IP-rate-limited more aggressively than the main API, and can 429 the browser, leaving broken avatars. On repos with many contributors (1000+ unique authors in a monorepo), this becomes a serious storm.

**Why it happens:**
- Each Pixi sprite loads its own texture by default — no deduplication.
- Browsers cache avatars but only after the first fetch completes; concurrent fetches for the same URL all miss.
- Developers test on small repos (10 authors) and don't see the issue.

**How to avoid:**
1. **Dedupe by author login in a `TextureCache: Map<login, PIXI.Texture>`** — load each avatar once, reference the same texture from N sprites.
2. **Lazy-load by viewport:** only load avatars for commits currently visible (cull + load). Use Pixi's `cullable` property.
3. **Use GitHub's size parameter:** `avatarUrl?s=32` instead of full-size 460px avatars — 10-100x smaller payload.
4. **Fallback colored circles with initials** while avatar loads — graph is usable immediately, avatars fill in progressively.
5. **Pack into a texture atlas** at render time: once all visible avatars are loaded, composite into a single texture atlas for GPU efficiency.

**Warning signs:**
- Network tab shows 50+ parallel requests to avatars.githubusercontent.com
- Broken-image icons in the graph
- DevTools → Performance shows long-tail requests blocking render

**Phase to address:** **Phase D** — dedup + lazy-load on the first graph UI PR.

---

### Pitfall 11: Sync worker and user query race conditions

**What goes wrong:**
User opens `/repo/foo/bar/graph` while the background sync is actively inserting commits. The API route queries `prisma.commit.findMany({ where: { repoId }})` and gets a snapshot with, say, 4,312 of 10,000 commits. DAG renders with a bizarre truncated history (graph ends mid-2023). User reloads, gets 6,821 commits. Thinks the app is broken.

Additional race: full sync and incremental sync fire simultaneously (user clicks "Refresh" while scheduled background sync is running). Both try to upsert the same SHAs. One hits `UNIQUE constraint failed` or (worse) writes stale data over fresh data if upserts aren't ordered.

**Why it happens:**
- No "sync in progress" flag visible to the UI.
- No lock between sync workers — assumption is they're serialized, but in dev with HMR two instances can run.
- SQLite single-writer means writes serialize, but they don't coordinate semantically.

**How to avoid:**
1. **Per-repo sync state row:** `RepoSyncState { repoId PK, status: 'idle'|'syncing'|'error', startedAt, commitCount, lastError }`. API/UI reads this before rendering.
2. **Single-flight lock:** use `SELECT ... FOR UPDATE` (or SQLite's `BEGIN IMMEDIATE`) to acquire the lock; second sync waits or returns "already syncing".
3. **UI states:**
   - `status=syncing AND commitCount < expectedCount` → show "Syncing commits… (4,312 of ~10,000)" with progress bar, render the partial graph with "Loading more…" indicator at the top.
   - `status=syncing AND commitCount=0` → show full-screen skeleton, not an empty graph.
4. **Commit visibility gate:** only render the graph when `RepoSyncState.status='idle'` OR the user opts into "show partial results". Default is wait-for-complete on first sync, stream-in on incremental.
5. **Append-only during sync:** sync worker writes with `INSERT OR IGNORE` (not upsert) — incremental sync on a partial set is safe because existing rows aren't touched.

**Warning signs:**
- Graph shows different commit counts on rapid refreshes
- `UNIQUE constraint failed` errors in sync logs
- Two sync workers running simultaneously in dev

**Phase to address:** **Phase A** (sync state + lock) and **Phase D** (UI states).

---

### Pitfall 12: NextAuth access token expires mid-sync

**What goes wrong:**
GitHub's OAuth access tokens (for OAuth apps, not GitHub Apps) don't expire by default, BUT if the user has opted into "Token expiration" in GitHub's developer settings, they expire after 8 hours and require refresh. A 10k-commit sync can take 5-30 minutes; if the token expires mid-sync, all subsequent API calls 401. The sync worker either crashes or — worse — silently errors every call and writes nothing, leaving a half-synced DB and a confused UI.

Related: if NextAuth doesn't expose the token to the background worker (JWT strategy keeps token in encrypted cookie, inaccessible server-side outside request context), the worker has no token at all.

**Why it happens:**
- NextAuth doesn't auto-refresh GitHub tokens (known limitation; refresh logic must be in the `jwt` callback).
- Multiple concurrent refresh attempts hit refresh-token race conditions (well-documented NextAuth issue).
- Background workers running outside request context can't access the session.

**How to avoid:**
1. **Store access token + refresh token + expiry in DB** (not just JWT cookie) in an `Account` row per user. Worker reads from DB.
2. **Refresh-on-401 pattern:** wrap GitHub API calls; on 401, refresh the token, retry once, fail if still 401.
3. **Refresh token mutex:** use a single-flight in-memory + DB lock so concurrent requests don't race to refresh.
4. **Check scopes on connect:** for private repos, require `repo` scope (full); for public-only, `public_repo` is enough. Check scopes in the `signIn` callback and surface a re-auth prompt if missing.
5. **Long syncs chunk into token-refresh-able units:** every 1000 commits, check token expiry — if < 5 min left, refresh before continuing.

**Warning signs:**
- 401 Unauthorized errors in sync logs
- Users on long-running syncs see "sync failed at X commits"
- Private repo sync returns empty (scope mismatch)
- "invalid refresh token" errors under load

**Phase to address:** **Phase A** — token lifecycle is core sync infrastructure.

---

### Pitfall 13: Re-render everything on every state change

**What goes wrong:**
User hovers over a commit dot to see tooltip → React state changes → entire Pixi scene re-renders → tearing, dropped frames on 10k commits. Same for pan/zoom if wired through React state: every pixel of pan triggers a re-render of everything.

**Why it happens:**
- Devs model Pixi like React: "state changed, re-render everything."
- Pan/zoom via `onWheel` + `setState` is the obvious pattern but goes through React's reconciler every frame.
- Pixi's scene graph is mutable — you're supposed to mutate it directly, not rebuild.

**How to avoid:**
1. **Separate concerns:** Pixi owns the scene graph and updates it imperatively from an event bus / refs. React owns the overlay UI (tooltips, legends, controls). They don't share state in a reactive way.
2. **Pan/zoom via Pixi's `viewport.x/y/scale`** — mutate directly in the pointerdown/move/up handlers, never go through React setState for viewport.
3. **Tooltip as a portaled DOM overlay** positioned via `pixi→screen` math, not a Pixi text object that needs scene-graph mutation.
4. **Dirty-flag rendering:** Pixi ticker runs continuously but use `app.render()` manually or `app.ticker.stop()` + explicit render calls when data actually changes. Avoid tick-every-frame if nothing is animating.
5. **Cull off-screen objects:** set `cullable=true` on commit sprites; Pixi skips draw calls for off-viewport items.

**Warning signs:**
- Pan/zoom janky or choppy at 60fps target
- Profiler shows React reconciliation during pan
- Frame time > 16ms during idle
- GPU draw calls in thousands on 10k-commit repo

**Phase to address:** **Phase D** — must be set up on the first interactive graph PR; retrofitting is painful.

---

## Moderate Pitfalls

### Pitfall 14: Prisma migration adds tables but existing `prisma generate` is stale

**What goes wrong:**
Developer adds `Commit`, `CommitParent`, `CommitClassification`, `RepoSyncState` models. Runs `prisma migrate dev`. Another developer pulls, forgets `prisma generate`, gets TypeScript errors referencing old schema, wastes 30 min debugging.

**How to avoid:**
- Add `postinstall: prisma generate` to `package.json` scripts.
- In CI, verify `npx prisma migrate status` is clean before tests.
- Document migration command in the phase PR description.

**Phase to address:** **Phase A**.

---

### Pitfall 15: Shallow GitHub history for very old repos

**What goes wrong:**
GitHub's GraphQL `history` connection is not infinitely deep — for very old repos (10+ years, 100k+ commits), GitHub may return empty `endCursor` before reaching root. The REST API has no such limit documented but practical timeouts kick in. Result: graph shows "end of history" at a commit that's clearly not the initial commit.

**How to avoid:**
- Check for "commit has no parent yet isn't the root commit" as a data integrity flag during sync.
- Surface this in UI: "Showing last N commits. Full history unavailable."
- For monorepos > 50k commits, consider limiting default sync depth (`since: "2 years ago"`) with an explicit "load older" button.

**Phase to address:** **Phase A**.

---

### Pitfall 16: Text rendering cost at zoom-out

**What goes wrong:**
Commit messages rendered as `PIXI.Text` (one per commit) → at zoom-out, all 10k text objects still exist in scene, consuming memory and draw time even though most are sub-pixel.

**How to avoid:**
- Use `BitmapText` with a pre-baked MSDF font atlas — 10,000+ text objects at minimal overhead (official Pixi guidance).
- LOD: below a zoom threshold, hide text entirely; show only commit dots.
- Truncate messages to N chars before creating the text object — don't rely on CSS-style text-overflow.

**Phase to address:** **Phase D**.

---

### Pitfall 17: Python agent crash leaves classifier state orphaned

**What goes wrong:**
Python agent subprocess dies mid-classification (OOM, CLI token expired, etc.). TypeScript side has `classifying=true` for 20 commits but no callback arrives. Those commits are stuck forever.

**How to avoid:**
- Heartbeat/timeout on the Python call (HTTP with `signal: AbortSignal.timeout(30_000)`).
- Reset `classifying=true` rows older than 5 min on app startup.
- Python agent writes intermediate results before processing next batch — crash loses at most one batch.

**Phase to address:** **Phase B**.

---

### Pitfall 18: Viewport math off-by-one causes pan/zoom drift

**What goes wrong:**
User zooms in 5x → pans right → zooms back out → the graph has drifted from its original position. Cause: zoom calculation uses screen coords but doesn't recompute the anchor point correctly.

**How to avoid:**
- Use the standard zoom-at-point formula: `worldPoint = (screenPoint - viewport.pos) / viewport.scale`, update scale, recompute `viewport.pos = screenPoint - worldPoint * newScale`.
- Unit test the viewport transform with fuzzed inputs.
- Clamp viewport to scene bounds to prevent "lost in space" states.

**Phase to address:** **Phase D**.

---

## Minor Pitfalls

### Pitfall 19: Prisma WAL pragma not persisted across connections

Prisma opens new connections that don't always inherit `PRAGMA journal_mode=WAL`. Set via `after-connect` hook or once at app init with raw query; verify with `SELECT * FROM pragma_journal_mode();`.

**Phase:** Phase A.

### Pitfall 20: `enableAiExplanations=false` default still fetches explanations

Flag is declared but the fetch path doesn't gate on it. Ensure the setting is checked at the classifier-queue entry, not at the UI.

**Phase:** Phase B.

### Pitfall 21: Graph tab appears in GitHub viewer nav even for unindexed repos

The graph route should gracefully handle `RepoSyncState` absent — show "Set up graph" CTA, not 404 or error.

**Phase:** Phase D.

### Pitfall 22: Existing `githubCache` ETag layer caches GraphQL responses incorrectly

The existing `cachedGitHubFetch` is REST-shaped (parses `Link` header). GraphQL has no Link header, and GraphQL cache keys need to include the query body hash, not just URL. Don't reuse `cachedGitHubFetch` for GraphQL; write a sibling `cachedGitHubGraphQL` with POST-body-aware caching.

**Phase:** Phase A.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Classify every commit on every sync | No cache logic needed | LLM cost explosion at scale, non-deterministic labels | Never (table-stakes for Phase B) |
| Hardcode `parent1Sha`, `parent2Sha` columns | Simpler schema, easier queries | Breaks on octopus merges, painful migration later | Never — use CommitParent join table from day 1 |
| Skip WAL/busy_timeout config | One less PRAGMA to remember | "database is locked" under concurrent load | Never — prod-critical |
| Fetch commits in RSC server component | Matches Next.js mental model | Couples render latency to DB write state; hydration pain | Never — always client-fetch graph data |
| Recompute DAG layout on every page load | No layout persistence logic | Slow first paint on big repos, CPU burn | Acceptable in prototype; must persist by Phase C ship |
| Pan/zoom via React state | Idiomatic React | 60fps target impossible at scale | Never — direct scene-graph mutation |
| Skip `rateLimit` field in GraphQL queries | Simpler queries | Budget blown silently before you notice | Never — include from first query |
| `temperature > 0` in classifier | "More creative" labels | Users see different labels on resync, report as bug | Never for a classifier task |
| Use `createMany` for updates | Prisma has it built-in | `createMany` ignores existing rows → silent skips | Never for sync — use upsert batch or raw |
| One avatar `<img>` per sprite | Simple markup | Network storm + broken avatars | Never — dedupe texture cache |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| **GitHub GraphQL** | Using `first:100` with nested `first:10` — cost multiplies | Flatten query, use REST for bulk commits, GraphQL for PR/check enrichment only |
| **GitHub REST commits endpoint** | Ignoring `Link: rel="next"` header | Follow `next` URLs; existing `cachedGitHubFetch` already parses this correctly — reuse it |
| **GitHub avatars CDN** | Loading full-size, one per sprite | Dedupe by login, request `?s=32`, use placeholder + lazy load |
| **Existing `cachedGitHubFetch` for GraphQL** | Reusing it with POST — cache key is URL only | Write separate `cachedGitHubGraphQL` with `hash(query+vars)` cache key |
| **NextAuth session in background worker** | Accessing `getServerSession` outside request | Persist access/refresh tokens in `Account` table; worker reads from DB |
| **Python agent via subprocess/HTTP** | No timeout, crashes block forever | `AbortSignal.timeout(30s)` + startup watchdog resets stuck `classifying=true` rows |
| **Prisma + SQLite WAL** | Assumed on by default — it isn't | Explicit `PRAGMA journal_mode=WAL` at app init + verify |
| **Prisma exclusive locking** | Silently disables WAL concurrency | Avoid `SET LOCK_MODE EXCLUSIVE`; if Prisma version forces it, pin WAL via raw query each connection |
| **Pixi.js in Next.js RSC** | Canvas rendering on server | `dynamic(import, { ssr: false })` + `'use client'` wrapper |
| **Pixi.js destroy in HMR** | Missing options leak textures | `app.destroy(true, {children:true, texture:true, textureSource:true})` |
| **Pixi.js v8 async Application.init** | Race condition on fast unmount | AbortController pattern in useEffect |
| **GitHub token scopes** | Private repos silently empty | Check scopes on `signIn` callback; prompt re-auth if missing `repo` |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Per-row Prisma upsert in sync | 30s+ sync times, DB locks | Batch 500 rows per `$transaction` or raw multi-row insert | > 500 commits |
| Pixi scene rebuild on state change | Choppy pan/zoom, > 16ms frames | Mutate scene imperatively; React owns overlays only | > 1000 visible nodes |
| `PIXI.Text` per commit | Slow zoom-out, high memory | `BitmapText` with MSDF atlas | > 500 text objects |
| Layout on every page load | Slow first paint, CPU pegged | Persist `CommitLayout` rows; recompute only for new SHAs | > 2000 commits |
| Unbounded WAL growth | `.db-wal` file gigabytes | Checkpoint on idle (`PRAGMA wal_checkpoint(TRUNCATE)`) | Long-running app with constant readers |
| Parallel avatar fetches | 429 from avatars CDN | Dedup + lazy + `?s=32` | > 50 unique authors |
| All commits rendered at zoom-out | Dropped frames | LOD: hide text & dots below threshold | > 5000 on-screen |
| No culling | Wasted draw calls | `cullable=true` + viewport bounds | > 1000 off-screen |
| GraphQL over-nesting | Points budget drained | Flatten, use REST for bulk | > 1000 commits |
| Classify-every-sync | $$$/rate limit | Cache by SHA + version | > 1000 commits |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Logging GitHub access tokens in sync error traces | Token leak if logs exposed | Redact `Authorization` headers in logger; never log full request objects |
| Storing GraphQL responses raw in `githubCache` SQLite with PII | Author emails, commit messages with secrets on disk unencrypted | DB is local-only per CLAUDE.md constraints — acceptable; but do add `.db` + `.db-wal` + `.db-shm` to gitignore (verify) |
| Trusting commit messages for HTML rendering in UI | XSS if rendered via `dangerouslySetInnerHTML` | Escape commit messages; or render as plain text in Pixi BitmapText |
| AI classifier sees private commit messages, sends to external provider | Proprietary code leak to LLM provider | Default `enableAiExplanations=OFF` (already specified); CLI-first providers (gh CLI → GitHub Models) keep data in GitHub's own AI perimeter |
| No scope validation on OAuth callback | User grants `public_repo`, tries to sync private repo → infinite retry loop | Check required scopes; surface re-auth prompt on first private-repo sync |
| Rate-limit message exposes token | Error handler echoes headers | Sanitize error output before displaying to user |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Empty graph during first sync with no indicator | User thinks feature is broken | Full-screen skeleton + progress "Syncing 4,312 of ~10,000 commits" |
| 30-second blank screen on first load | User navigates away | Show partial graph as commits arrive (stream-in); sync progresses visibly |
| Labels flip between runs ("feat" → "fix") | Users report "AI is broken" | Deterministic classifier (temp=0), cache forever, surface `modelVersion` |
| Graph rearranges on resync despite same data | Users don't trust the tool | Deterministic layout + persisted `CommitLayout` |
| "Sync" button with no feedback | Users spam-click | Disable button during sync; show progress + "cancel" option |
| Force-pushed commits vanish silently | User confused why X is gone | Toggle "Show rewritten history" with explanation |
| Octopus merge shown as 2-parent | User sees GitHub differently than RepoVault | N-parent rendering from day 1 |
| Avatars take 5s to load, commits shown without them | Graph looks "wrong" briefly | Colored-initial placeholders instant, avatars fill in |
| AI explanations enabled by default | Costly for users who don't want it | Default OFF (already spec'd as `enableAiExplanations: default OFF`) |
| No indication which lane is "main" / default branch | User can't orient | Thicker line, distinct color for default branch lane |
| Graph loads everything at once | Laggy initial paint | Virtualize: only render in-viewport + buffer; lazy-enrich on scroll |

---

## "Looks Done But Isn't" Checklist

- [ ] **Commit graph renders:** Verify it renders after force-push on source branch (reachability reconciliation works)
- [ ] **Commit graph renders:** Verify on a repo with octopus merges (Linux kernel mirror, Chromium) — all N parents visible
- [ ] **Commit graph renders:** Verify on repo with orphan branches (gh-pages) — doesn't overlap main
- [ ] **Sync completes:** Verify on 10k-commit repo without hitting secondary rate limit (include `rateLimit` field in every GraphQL query + log)
- [ ] **Sync completes:** Verify on private repo (correct OAuth scopes)
- [ ] **Sync completes:** Verify during token refresh (mid-sync token expiry handled)
- [ ] **HMR works:** Save the graph component 10+ times in dev without WebGL context warnings
- [ ] **Memory stable:** Navigate in/out of graph tab 20 times; Chrome Memory tab shows no monotonic growth
- [ ] **Layout deterministic:** Run layout twice on same data → bit-identical output
- [ ] **Classifier cached:** Resync → no additional LLM calls for existing commits
- [ ] **Classifier resilient:** Kill Python agent mid-classify; watchdog resets stuck rows on next tick
- [ ] **Partial sync UI:** Open graph mid-sync → progress indicator, not empty graph
- [ ] **Race condition safe:** Trigger two syncs simultaneously → second returns "already syncing" or queues
- [ ] **WAL mode confirmed:** `PRAGMA journal_mode` returns `wal` in prod DB
- [ ] **Avatars efficient:** Network tab shows one fetch per unique author, not per commit
- [ ] **Pan/zoom smooth:** 10k-commit repo, pan at 60fps (Chrome Performance profiler)
- [ ] **Octopus test fixture:** Automated test passes with a ≥3-parent merge
- [ ] **Default-OFF AI explanations:** Fresh user sees no AI explanations until they opt in
- [ ] **Graph vs GitHub parity:** Random spot-check: commit X in graph matches commit X on github.com/commits
- [ ] **No `PIXI.Graphics.clear() + redraw` pattern in hot paths:** Known v8 leak; verify grep
- [ ] **`CommitParent` table, not `parent1/parent2` columns:** Verify schema
- [ ] **`temperature=0` in classifier prompt:** Verify prompt config
- [ ] **GraphQL cache keys include query hash:** Verify new `cachedGitHubGraphQL` separate from REST cache

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| DB half-synced after crash | LOW | Resume via `since: lastCommitDate`; `INSERT OR IGNORE` makes it idempotent |
| Ghost commits from force-push | MEDIUM | Add reachability reconciliation job; mark unreachable; UI filter |
| Non-deterministic layout | HIGH | Rewrite layout with tiebreaker + persist to `CommitLayout`; requires schema migration + full re-layout of existing repos |
| Token expired mid-sync | LOW | Add refresh-on-401 wrapper; retry failed sync |
| WebGL context exhausted | MEDIUM | Add proper destroy() with options; page reload clears; user-facing: "reload to restore graph" fallback |
| Classifier stuck-state | LOW | Watchdog resets `classifying=true` rows older than 5 min on startup |
| DAG doesn't handle octopus | HIGH | Refactor `parents` from `parent1Sha/parent2Sha` to `CommitParent` join table; re-sync |
| Layout rearranges on resync | HIGH | Persist layout; migrate existing repos by running layout once with stable algorithm |
| Avatar storm causes 429 | LOW | Dedupe by login, add `?s=32`, throttle loader |
| Rate limit exhausted | LOW | Back off until `rateLimit.resetAt`; show "Rate limited, resuming at HH:MM" UI; resume where left off |
| Hydration mismatch | LOW | Convert to `dynamic({ ssr: false })`; fetch data client-side |
| N+1 upsert lockups | MEDIUM | Switch to batched `$transaction` or `$executeRaw` multi-row insert |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1. GraphQL point budget exhaustion | Phase A | Every GraphQL query logs `rateLimit.cost`; asserted < 10 in review |
| 2. Force-push ghost commits | Phase A (reconciliation) + Phase D (toggle) | Test with `git push --force` on test repo, verify unreachable flag set |
| 3. Pixi WebGL context leak in HMR | Phase D | Chrome DevTools memory stable across 20 HMR cycles |
| 4. Non-deterministic layout | Phase C | Layout snapshot test passes bit-identical |
| 5. Octopus merge not handled | Phase A (schema) + Phase C (layout) | Fixture with 3-parent commit renders all 3 edges |
| 6. Orphan branch visualization | Phase A (sync all refs) + Phase C (multi-root) | `gh-pages` branch renders in separate swim band |
| 7. Prisma upsert N+1 / DB locks | Phase A | Initial 10k-commit sync < 30s; `PRAGMA journal_mode=wal` confirmed |
| 8. AI classifier cost runaway | Phase B | Resync produces 0 new LLM calls for existing SHAs |
| 9. SSR hydration mismatch | Phase D | No "Hydration failed" console errors on graph route |
| 10. Avatar URL storm | Phase D | Network tab shows one fetch per unique author, `?s=32` params |
| 11. Sync/query race conditions | Phase A + Phase D | Open graph mid-sync → progress UI, not empty |
| 12. Token expiry mid-sync | Phase A | Simulate token expiry → sync resumes with refreshed token |
| 13. Re-render storm on pan/zoom | Phase D | 60fps on 10k commits during pan |
| 14. Stale Prisma generate | Phase A | `postinstall` script; CI check |
| 15. Shallow GitHub history | Phase A | UI shows "end of history" flag if not root commit |
| 16. Text rendering at zoom-out | Phase D | BitmapText + LOD; profiler clean at zoom-out |
| 17. Python agent crash stuck-state | Phase B | Kill agent mid-classify → watchdog resets within 5 min |
| 18. Viewport math drift | Phase D | Unit tests on zoom-at-point math |
| 19. WAL pragma not persisted | Phase A | Each connection verifies journal_mode on checkout |
| 20. `enableAiExplanations` gate bypass | Phase B | Fresh user + default-OFF → zero AI calls |
| 21. Graph tab for unindexed repo | Phase D | "Set up graph" CTA shown, not 404 |
| 22. GraphQL cache misuse | Phase A | New `cachedGitHubGraphQL` wrapper with body-hash keys |

---

## Sources

- [GitHub: Rate limits and query limits for the GraphQL API](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api) — HIGH (official, confirms 5000 pts/hr + 2000 pts/min secondary limit)
- [GitHub: Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) — HIGH (official)
- [GitHub Community Discussion #189255: Working with the GitHub API rate limit](https://github.com/orgs/community/discussions/189255) — MEDIUM
- [PixiJS v8 Migration Guide](https://pixijs.com/8.x/guides/migrations/v8) — HIGH (official Pixi docs, confirms async init, destroy options)
- [PixiJS Performance Tips](https://pixijs.com/8.x/guides/concepts/performance-tips) — HIGH (official, culling + BitmapText guidance)
- [PixiJS BitmapText guide](https://pixijs.com/8.x/guides/components/scene-objects/text/bitmap) — HIGH
- [pixijs/pixijs Issue #11550: Memory leak regression in PIXI.Graphics (WebGL)](https://github.com/pixijs/pixijs/issues/11550) — HIGH (known open bug)
- [pixijs/pixijs Issue #8215: Too many active WebGL context even after destroyed](https://github.com/pixijs/pixijs/issues/8215) — HIGH
- [pixi-react Issue #547: Possible memory leak](https://github.com/pixijs/pixi-react/issues/547) — MEDIUM
- [Next.js: Lazy Loading guide](https://nextjs.org/docs/pages/building-your-application/optimizing/lazy-loading) — HIGH (official, `dynamic({ssr:false})` pattern)
- [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) — HIGH (official)
- [SQLite: Write-Ahead Logging](https://sqlite.org/wal.html) — HIGH (official, single-writer semantics)
- [Prisma: Transactions and batch queries](https://www.prisma.io/docs/orm/prisma-client/queries/transactions) — HIGH (official)
- [Prisma Discussion #12787: How to bulk insert with SQLite](https://github.com/prisma/prisma/discussions/12787) — MEDIUM (no upsertMany, workarounds)
- [Prisma Issue #4998: Efficiently create many records](https://github.com/prisma/prisma/issues/4998) — MEDIUM (open, confirms batched upsert absent)
- [prisma-engines Issue #4675: Why use exclusive locking mode in SQLite](https://github.com/prisma/prisma-engines/issues/4675) — HIGH (confirms exclusive locking interacts badly with WAL)
- [Prisma Discussion #15966: SQLite WAL connection management](https://github.com/prisma/prisma/discussions/15966) — MEDIUM
- [SQLite concurrent writes / database is locked](https://tenthousandmeters.com/blog/sqlite-concurrent-writes-and-database-is-locked-errors/) — MEDIUM
- [NextAuth Discussion #3940: Refresh token rotation race conditions](https://github.com/nextauthjs/next-auth/discussions/3940) — MEDIUM
- [NextAuth Discussion #4416: Github provider not returning refreshToken](https://github.com/nextauthjs/next-auth/discussions/4416) — MEDIUM
- [Auth.js: Refresh Token Rotation](https://authjs.dev/guides/refresh-token-rotation) — HIGH (official)
- [Git: merge-strategies (octopus)](https://git-scm.com/docs/merge-strategies) — HIGH (official, confirms N>2 parents)
- [NetworkX: DAG Topological Layout](https://networkx.org/documentation/stable/auto_examples/graph/plot_dag_layout.html) — HIGH (reference algorithm)
- [d3-dag layout algorithms](https://github.com/erikbrinkman/d3-dag) — HIGH (SOTA layered DAG layout)
- [yWorks: Layered Graph Layout](https://www.yworks.com/pages/layered-graph-layout) — MEDIUM (commercial, good conceptual reference)
- [GitHub Blog: Shallow and partial clone](https://github.blog/open-source/git/get-up-to-speed-with-partial-clone-and-shallow-clone/) — HIGH
- Existing RepoVault ETag cache: `D:/repos/RepoVault/src/lib/github-cache.ts` — HIGH (direct code read, informs REST-for-bulk reuse + GraphQL sibling wrapper)
- Existing RepoVault Python agent: `D:/repos/RepoVault/python-agent/main.py` — HIGH (subprocess CLI pattern, FastAPI endpoint shape informs Pitfall 17)

---
*Pitfalls research for: GitGowen v0.1 (commit graph feature inside RepoVault)*
*Researched: 2026-04-18*
