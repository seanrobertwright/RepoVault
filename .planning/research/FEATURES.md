# Feature Research — GitGowen v0.1 (Commit Graph)

**Domain:** Git commit-graph visualization inside RepoVault
**Researched:** 2026-04-18
**Confidence:** HIGH (landscape well-documented; multiple direct competitor references)
**Scope guard:** This document covers ONLY v0.1 of GitGowen (per-repo graph foundation). v0.2–v0.4 items appear in deferred / anti-feature sections strictly for scope boundary clarity.

---

## Executive Summary

The 2026 commit-graph landscape is mature and opinionated. Three reference tools dominate design language:

1. **GitKraken Desktop / GitLens** — the gold standard for DAG rendering. Columnar branch lanes, curved merge strokes, pinned branches, smart branch visibility, right-click commit actions.
2. **VSCode Git Graph (mhutchie)** — the de-facto minimum viable shape users internalize: dot + curved-line graph on the left, commit rows on the right (SHA, subject, author, date, refs inline).
3. **Fork / GitUp** — raw performance benchmarks. GitUp renders ~40k commits in <1s; Fork stays responsive on "thousands of commits." This is the bar users unconsciously compare against.

Every competitor converges on the same basic visual grammar: **colored dots on lanes, curved strokes for merges, ref chips (branches/tags) floating near the head commit, author avatar/initials next to the commit row, right-side drawer or bottom panel for commit detail**. Deviating from this grammar would feel wrong.

The AI classification layer is GitGowen's actual differentiator. Conventional-commit taxonomy is well-established (feat/fix/docs/refactor/perf/style/test/build/ci/chore/revert). `security` is NOT standard — it's a custom extension several teams add. Domain tags (auth/db/ui/api/build) have academic precedent from issue-tagging research (precision ~84% with TF-IDF+ML), so the taxonomy direction is reasonable.

---

## Feature Landscape

### Table Stakes (Users Expect These for v0.1 to Feel Legitimate)

Features that are non-negotiable. Missing any of these and GitGowen feels like a prototype, not v0.1.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Columnar branch lanes with colored dots** | Every Git GUI since gitk uses this. Users pattern-match instantly. | MEDIUM | Pixi.js Graphics. Lane assignment via straightforward DAG layout (pvigier's blog covers the core algorithm). Reuse lane colors deterministically by branch ref or lane index. |
| **Curved strokes for merge commits** | Straight lines look like a Gantt chart; curves read as "two histories merging." | MEDIUM | Pixi.js Bezier/quadratic curve. Draw behind commit dots. Cache as texture when static (per PixiJS perf tips). |
| **Commit row beside the lane** (SHA short, subject, author, relative date) | GitHub, GitKraken, VSCode Git Graph all use this layout. | LOW | HTML/React row overlaid on / beside Pixi canvas, OR drawn inside Pixi with BitmapText. Recommend hybrid: Pixi for graph column, DOM for rows (better a11y, easier to select text). |
| **Click commit → drawer with msg/author/parents/files/stats** | Core inspection workflow. Without it, the graph is read-only eye candy. | MEDIUM | Reuse existing RepoVault slide-in panel pattern (from v1.1). Fetch via existing GitHub API client w/ ETag caching. GraphQL `commit(oid:)` returns message, author, parents, associatedPullRequests, and file list in one call. |
| **Branch labels (chips) near HEAD commit of each branch** | Every tool does this. Floating chip with branch name, colored to match lane. | LOW-MEDIUM | Render as DOM overlays positioned from Pixi world coords OR as Pixi Container with Text. Stack vertically when multiple refs share a commit. GitKraken pins long-lived branches (main) to leftmost lane — worth replicating for v0.1. |
| **Tag labels (chips, visually distinct from branches)** | Users expect tag vs branch disambiguation at a glance. | LOW | Same rendering as branch chips, different icon/shape (triangle or tag-icon prefix) and typically a different color family (yellow/amber is conventional). |
| **Author avatars (or initials fallback)** | GitKraken, Fork, Tower, Sourcetree all show these. Users scan by face. | LOW | GitHub REST/GraphQL provides `avatarUrl`. Show 16–20px circle adjacent to author name in the commit row. Fallback: colored circle with initials (seeded by email hash) when avatar missing/404. Preload & cache. |
| **Pan (click-drag) and zoom (mouse wheel)** | Pixi canvas norm. Users expect these without instruction. | LOW-MEDIUM | Pixi.js supports this via `pixi-viewport` library or custom. Wheel = vertical scroll through time; Ctrl+wheel = zoom density. Clamp zoom range. |
| **Vertical scroll through history (most recent at top)** | GitHub, GitKraken, GitLens convention. | LOW | Primary scroll axis. Wire mouse wheel & trackpad naturally. |
| **Virtualization — render only visible commits (+padding)** | Mandatory for 2k+ commits goal. Naive full-canvas render is O(n×w) memory. | MEDIUM-HIGH | Per pvigier: allocate canvas for viewport only, recompute visible slice on scroll. Keep ~20 commits padding above/below viewport to avoid stroke pop-in. |
| **Loading states: initial sync vs incremental** | Users panic if they see an empty graph for 10s with no feedback. | LOW | Skeleton rows + progress bar for initial sync (e.g., "Loading commits… 450 / 2,000"). Silent background refresh when stale-while-revalidate kicks in (per PROJECT.md caching strategy). |
| **Empty state + error state** | Rare but catastrophic without them. Empty repo, network error, rate-limit exhaustion. | LOW | Reuse RepoVault's existing empty-state component patterns. Distinguish rate-limit (actionable: "Retry at HH:MM") from generic error. |
| **Commit drawer close keyboard shortcut (Esc)** | Universal expectation. | LOW | Same pattern as existing RepoVault slide-in panels. |
| **Cyberpunk/synthwave theme compliance** | Project-level requirement per PROJECT.md. | LOW-MEDIUM | Pixi colors must come from theme tokens, not hardcoded. Glow/neon on active commit dot, pink/cyan/purple palette matching existing themes. |

#### Handling of Very Large Histories (10k+ commits) — What Competitor Tools Do

This is the single biggest technical risk for v0.1. Reference behaviors:

- **GitUp** — ~40k commits rendered in <1s. Native code, entire graph computed upfront but displayed through viewport.
- **Fork** — "Stays responsive on repos with thousands of commits." Native code, incremental layout.
- **GitKraken Desktop** — Paginates, lazy-loads on scroll. Uses Smart Branch Visibility to hide irrelevant branches, reducing lane count (biggest perf win — lane count matters more than commit count).
- **VSCode Git Graph** — Loads N commits at a time (configurable, default 500), "Load More" on scroll-end. Simple but effective.
- **CommitGraph (React OSS ref)** — Infinite scroll with pagination.

**Recommended v0.1 approach:**
- GraphQL fetch in pages of 100–250 commits (GitHub `history(first: N, after: cursor)` on branch ref).
- Prisma stores incremental sync state (per PROJECT.md — "Background GitHub GraphQL sync worker, stale-while-revalidate caching into Prisma").
- Viewport virtualization (render only visible commits + small padding) from day one — non-negotiable above ~1k commits.
- Target: smooth 60 FPS pan/zoom on 2k commits, usable on 10k commits. Match competitor expectation; do not attempt to beat GitUp's 40k benchmark in v0.1.

---

### Differentiators (Nice to Have — Unlock in v0.1 Only if Cheap)

Features that would elevate v0.1 above a "basic graph viewer," IF they fall out naturally from the v0.1 architecture. Each must be re-evaluated during phase planning for true cost.

| Feature | Value Proposition | Complexity | Ship in v0.1? |
|---------|-------------------|------------|---------------|
| **Hover tooltip on commit dot** (subject + author + date) | Saves a click for quick scanning. Universal in mature tools. | LOW | **YES if cheap** — single DOM tooltip, reuse RepoVault tooltip component. No new state, no new data. Strong ROI. |
| **AI classification badge in commit row** (inline next to subject) | Visual pattern-matching of feat/fix/refactor at scroll speed. This IS the GitGowen differentiator. | MEDIUM | **YES — this is core v0.1 value.** Colored pill, 40–60px wide, left of subject. See AI Classification section below. |
| **Highlight ancestors/descendants of selected commit** | Helps users trace merge origins. Stiltsoft, GitLens offer this. | MEDIUM-HIGH | **NO — defer.** Requires DAG walk + re-render pass + extra state. Worth it in v0.2/v0.3 with filter feature, not now. |
| **Minimap / scroll indicator on right edge** | GitLens offers this (experimental). Useful on 10k+ repos. | MEDIUM | **NO — defer.** Nontrivial to build in Pixi. High value only at scale GitGowen v0.1 isn't targeting. |
| **Jump-to-commit by SHA (input box + Enter)** | Power-user shortcut. Commonly expected by git-CLI-savvy users. | LOW-MEDIUM | **MAYBE** — v0.2 defers "search"; a bare SHA-prefix jump is narrower than search. Recommend **defer** to stay on scope; v0.2 covers it. |
| **Color-code commit dots by author** | Visual author differentiation without scanning avatars. | LOW | **NO — defer to v0.2.** v0.2 includes "classification-as-color"; conflicts with this. Pick one color channel meaning. |
| **Color-code commits by recency (dimming older)** | Aids "where is recent activity" scanning. | LOW | **NO — defer.** Same reason as author-color; commits-by-AI-class is v0.2's coloring strategy. |
| **Ref tooltip (hover branch/tag chip → upstream info, ahead/behind)** | Present in GitKraken. Low cost if GraphQL already returned it. | LOW | **YES if GraphQL data is already there** — ahead/behind requires upstream comparison which needs an extra query. Tooltip with just ref type + target is cheap. |
| **Copy-SHA button in commit drawer** | Universal convenience. | LOW | **YES** — trivial, part of drawer implementation anyway. |
| **Deep-link to commit** (`/repo/owner/name/graph?c=abc123`) | Shareable URLs. v0.4 calls this out as polish. | LOW-MEDIUM | **NO — defer to v0.4** explicitly. Respect scope. But design drawer state so URL-sync can bolt on later (store selected SHA in URL search param from day one IS a 10-line change; worth doing). |
| **"Compare to main" subtle marker on commit** (ahead/behind) | Low-cost context for understanding branch state. | MEDIUM | **NO — defer.** Needs extra ref-comparison GraphQL calls; not justified for v0.1. |

**Recommended differentiators for v0.1:** hover tooltip, AI classification badge (core), copy-SHA button, ref tooltip (if data free). Everything else defers.

---

### Anti-Features (Explicitly NOT in v0.1 Scope)

Scope boundaries. If asked to add any of these mid-v0.1, defer or push back.

| Feature | Why Tempting | Why Out of Scope for v0.1 | Alternative / When |
|---------|--------------|---------------------------|--------------------|
| **Filters** (by author, date, classification, path) | High user value; every mature tool has them. | Locked to v0.2 per milestone plan. Building filters pre-classification pipeline means rework. | v0.2 after classifier is stable. |
| **Full-text commit search** | Expected by power users. | Locked to v0.2. Requires either client-side index over synced commits or GraphQL search API; non-trivial. | v0.2. (SHA-prefix jump also deferred to v0.2 per consistency.) |
| **PR overlay on graph** (mark commits that are PR heads) | Makes the graph useful for code review workflows. | Locked to v0.2. Requires joining PR data onto commits. | v0.2, after v0.1 data model is stable. |
| **Classification-as-color** (recolor dots by AI label) | Natural extension of v0.1's classification badges. | Locked to v0.2. v0.1 classification may still be tuning; recoloring based on unstable labels is jarring. | v0.2. v0.1 uses badges only — lower commitment if taxonomy changes. |
| **Multi-repo / global graph** (swim lanes per repo) | Big differentiator long-term. | Locked to v0.3. Requires collection-picker integration and swim-lane layout algorithm. | v0.3. |
| **Animations / motion** (commits sliding in on sync, transitions) | Polish that feels premium. | Locked to v0.4. Pixi supports it but budget is for correctness in v0.1. | v0.4. |
| **Keyboard navigation through commits** (j/k, arrow keys) | Power-user win. | Locked to v0.4 polish. Needs focus management model first. | v0.4. |
| **Shareable URL with full state** (selected commit + zoom + pan) | Shareability. | Locked to v0.4. (Note above: sync ONLY selected-SHA in URL in v0.1; zoom/pan can wait.) | v0.4. |
| **Any write action** — rebase, cherry-pick, revert, merge, checkout, push, stage | This is what GitKraken does. Adding one feels natural, then another… | **Hard out.** RepoVault is read-only for v0.1 per PROJECT.md constraints. Write actions require a local git worktree model RepoVault does not have. | Never in v0.1. Possibly a separate product direction much later. Users who want this use GitKraken. |
| **Full diff viewer inside graph drawer** | Tempting — "show me what changed here." | RepoVault already has a syntax-highlighted file viewer (v1.1). Deep-link to existing viewer instead of rebuilding. | Link out to existing file viewer from commit drawer. Shows file list + link; user clicks to open the viewer they already know. |
| **CI / check status badges on commits** (green/yellow/red dot) | Present in GitHub's commits page. | Out of scope for v0.1 — requires Checks API integration per-commit. | Consider for v0.2 or beyond. Not urgent; AI classification is the differentiator, not CI status. |
| **Live webhook updates** (graph updates as commits are pushed) | Feels magical. | PROJECT.md constraints: "no real-time notifications/push; polling or on-demand refresh is fine." | Rely on existing sort-and-auto-sync from v1.1. User refreshes or returns to tab; stale-while-revalidate picks up new commits. |

---

### AI Commit Classification (Core Differentiator Detail)

This is the feature that makes GitGowen distinct from VSCode Git Graph, Fork, or a simple GitHub-embed. Details below per the downstream consumer requirement.

#### Taxonomy — Is the Proposed Set Reasonable?

**Proposed in milestone:** conventional-commit types (feat/fix/refactor/perf/docs/test/chore/security) + domain tags (auth/db/ui/api/build).

**Validation against prior art:**

| Source | Types Used | Notes |
|--------|------------|-------|
| **Conventional Commits v1.0** | feat, fix (semver-impacting) | Only these two are specified as "MUST" in the spec. |
| **@commitlint/config-conventional** (Angular) | feat, fix, build, chore, ci, docs, style, refactor, perf, test, revert | De-facto industry standard. Most widely adopted. |
| **cz-git / Commitizen defaults** | Same as above + optional "wip" | Matches commitlint. |
| **GitHub Linguist / typical OSS practice** | Same as above | No extension for security. |
| **Proposed GitGowen v0.1** | feat, fix, refactor, perf, docs, test, chore, **security** | Mostly standard; `security` is custom. |

**Findings:**

1. **feat/fix/refactor/perf/docs/test/chore is a reasonable subset** of the Angular/commitlint standard. HIGH confidence — this matches what real-world commit messages use.
2. **Missing from proposed set:** `style`, `build`, `ci`, `revert`. These show up in the wild. Recommendation:
   - Add `build` and `ci` (genuinely distinct from chore; common in Node/Next.js repos like RepoVault itself).
   - Fold `style` into `refactor` for classification (AI will struggle to distinguish them; users don't care).
   - `revert` is detectable by "Revert " prefix — classify deterministically, skip the AI call.
3. **`security` is non-standard but defensible.** No widely-used Conventional Commits extension includes it. Several teams (AWS, Microsoft OSS) add it as a custom type. Given RepoVault's existing cross-repo security dashboard (v1.1), surfacing security-relevant commits is on-brand. **Keep it, but treat as a first-class badge (e.g., red/orange) because users will scan for it.**
4. **Domain tags (auth/db/ui/api/build) have academic precedent.** Research on API-domain issue labeling (ResearchGate, see sources) uses similar categories — Util, App, UI, Network, DB, Security, IO, ML, DevOps — with 84% precision using TF-IDF + ML. MEDIUM-HIGH confidence the direction works.
   - **Note the collision:** `build` appears in both the type list and the domain list. Pick ONE. Recommend `build` lives as a **type** (it modifies build system), and domain tags cover horizontal concerns (auth/db/ui/api/infra). Rename v0.1 domain `build` → `infra` or `devops` to avoid ambiguity.
5. **Recommended final v0.1 taxonomy:**
   - **Types (one per commit, required):** feat, fix, refactor, perf, docs, test, build, ci, chore, security, revert
   - **Domains (zero-to-many per commit, optional):** auth, db, ui, api, infra
   - Revert detected deterministically (skip AI); "Merge " commits should also skip AI and get a passive label.

**Confidence:** HIGH on type taxonomy; MEDIUM on domain taxonomy (academic precedent but project-specific — real data will show if these are the right five).

#### Display in Commit Drawer

Based on competitor patterns (GitLab labels, GitHub PR labels, GitKraken tag chips):

| Element | Display | Location |
|---------|---------|----------|
| **Type badge** | Colored pill, 50–70px, uppercase or title-case label | Top of drawer, next to SHA. Also inline in commit row (compact form). |
| **Domain badges** | Smaller secondary pills, subtle colors, max 3 shown + "+2 more" | Below type badge in drawer. Hidden from inline row (row gets type only, to avoid clutter). |
| **Color convention (recommended):** | | |
| feat | green | matches npm "new feature" green |
| fix | blue | matches info / bugfix conventions |
| refactor | purple | matches RepoVault synthwave palette |
| perf | pink/magenta | high-signal color in synthwave |
| docs | gray | low-signal |
| test | teal | low-signal |
| chore / build / ci | muted gray | very low signal |
| security | red/orange | **high-signal — must stand out** |
| revert | dashed outline gray | passive |

**Row-level (inline with commit subject):** just the type pill, 40–50px. Domain badges only in drawer — inline would crowd the row at small zoom.

**AI-confidence signal:** consider a subtle opacity reduction or dashed border when classifier confidence is below a threshold (e.g., 0.6), telling the user "this is a best guess." Even a tiny visual cue here preempts the "why did it say feat when it's clearly a refactor?" complaint.

#### Classification Latency — Batch vs On-Demand

**Recommendation: Batch on sync, with opportunistic on-demand fallback.**

Reasoning based on research:

| Strategy | Pros | Cons | Fit for GitGowen |
|----------|------|------|------------------|
| **On-demand per commit** (classify when commit scrolls into view) | No wasted work. Immediate for viewed commits. | Flicker as labels appear. 100s of classifier calls during scroll. Network chatty. | **BAD** — UX is worse than waiting. |
| **Batch on sync** (classify every new commit in background right after sync) | Labels present when user opens graph. Batch API cost savings (OpenAI Batch API is 50% cheaper per sources; local Python AI Scout agent has similar bulk-vs-one overhead ratio). Single progress bar. | Initial sync longer. If AI Scout is slow, graph is unlabeled briefly. | **GOOD** — matches RepoVault's existing "background GitHub GraphQL sync worker" pattern. |
| **Hybrid (batch on sync, on-demand for cache-miss)** | All the batch pros, plus graceful degradation if batch didn't cover a commit. | Slightly more code. | **BEST** — recommended for v0.1. |

**Concrete guidance:**
- When background sync worker ingests new commits into Prisma, enqueue them to the Python AI Scout agent in batches of 20–50 (matches typical LLM batch economics; UC Berkeley study shows diminishing returns beyond ~64).
- Classification results write back to Prisma columns on Commit table: `aiType`, `aiDomains` (JSON array), `aiConfidence`, `aiClassifiedAt`.
- Graph UI reads classifications from Prisma — zero LLM calls during rendering.
- If a commit is rendered without a classification (cache miss), show a muted "classifying…" shimmer for 1s then fall back to blank. Enqueue an on-demand classification request in the background.
- **Prompt shape:** single prompt per batch that returns JSON: `[{sha, type, domains[], confidence}, ...]`. Reduces round-trips per latency-optimization guidance.
- **Input to classifier:** commit subject + body + up to 3 changed file paths (no diffs — diffs are huge and burn tokens). File paths alone give strong signal for domain tags (`src/auth/` → auth, `prisma/` → db).

**Complexity: MEDIUM-HIGH** — mostly because it crosses Node (sync worker) ↔ Python (AI Scout) process boundaries, but those already exist in RepoVault so the wiring is routine.

#### `enableAiExplanations` (Opt-In, Default OFF) — 1-Line Summaries

**Prior art for minimal AI commit summaries:**

| Tool | Behavior |
|------|----------|
| **GitLens AI features (GitKraken)** | Generates commit explanations on-demand via LLM. Opt-in. Displayed in commit drawer. |
| **Copilot for Docs / Copilot Chat** | "Summarize this commit" is a known workflow. Usually multi-sentence. |
| **LLMCommit (OSS)** | Generates commit messages from diffs in ~2.5s. Focused on writing, not reading. |
| **APCE (AI-Powered Commit Explorer, 2025 research)** | Explicitly targets AI-generated commit explanations. Academic precedent for this feature. |

**Recommendations:**
- **One line, ≤120 chars.** Anything longer feels like reading the commit message twice.
- **Generate only when drawer opens AND setting is ON.** Never batch (cost/latency vs value is poor — most commits never get opened). This is the opposite of classification batching, and that asymmetry is correct.
- **Cache aggressively in Prisma.** Once generated for a commit, reuse forever. Invalidation only on user-triggered regenerate.
- **Display:** italic gray text directly under the commit subject in the drawer. Preface with small AI icon so users never mistake it for part of the actual commit message.
- **Default OFF per PROJECT.md.** Correct — respects users who don't want LLM cost/latency on every drawer open.
- **Complexity: LOW-MEDIUM.** AI Scout agent can handle; essentially a prompt template + cache layer.

**Confidence: MEDIUM.** Pattern is established (GitLens AI, APCE) but the UX has no single "winning" form yet. Ship it minimal, iterate.

---

## Feature Dependencies

```
[Existing GitHub API client w/ ETag]     <-- v1.0 shipped
        |
        v
[GraphQL commit history fetch]            <-- v0.1 NEW
        |
        v
[Prisma schema: Commit, CommitClassification] <-- v0.1 NEW
        |
        +--> [Background sync worker]     <-- v0.1 NEW (extends existing auto-sync)
        |       |
        |       v
        |   [Python AI Scout agent: classify batch] <-- v0.1 NEW
        |
        v
[Pixi.js graph renderer]                  <-- v0.1 NEW
        |
        +--> [DAG layout algorithm]       <-- v0.1 NEW
        +--> [Viewport virtualization]    <-- v0.1 NEW
        +--> [Pan/zoom controls]          <-- v0.1 NEW
        +--> [Branch/tag chip overlay]    <-- v0.1 NEW (DOM, positioned from Pixi world coords)
        +--> [Avatar fetching]            <-- reuse existing user-avatar pattern
        |
        v
[Commit drawer]                           <-- v0.1 NEW
        |
        +--> [Reuses existing slide-in panel from v1.1]
        +--> [Links out to existing syntax-highlighted file viewer from v1.1]
        +--> [enableAiExplanations setting + on-demand summary]

[AI classification badges]                <-- v0.1 NEW
        |
        +-- ENHANCES --> [Commit row rendering]
                         [Commit drawer]

[classification-as-color]  CONFLICTS WITH  [author color-coding]
[classification-as-color]  CONFLICTS WITH  [recency dimming]
        (all three compete for the same color channel — v0.2 picks one)
```

### Dependency Notes

- **GraphQL commit history fetch depends on existing GitHub API client.** RepoVault's ETag-caching client (v1.0) must be extended with paginated `history()` queries. This is the same auth/rate-limit surface the app already has — LOW risk.
- **Prisma schema changes require a migration.** Adding `Commit` and `CommitClassification` tables. Standard Prisma migration; no downtime concern since RepoVault is local-only per PROJECT.md.
- **Background sync worker extends v1.1's auto-sync.** Don't build a new worker; add a "commit sync" task to the existing job. Reduces v0.1 surface area.
- **Python AI Scout agent already exists** (per PROJECT.md — "via existing Python AI Scout agent"). Add a `classify_commits(batch)` endpoint. No new process to spawn.
- **Commit drawer reuses v1.1 slide-in panel.** Core UX pattern is proven; just compose different content inside. HIGH leverage, LOW risk.
- **Commit drawer links out to v1.1 syntax-highlighted file viewer** instead of embedding a diff viewer. Avoids rebuilding Shiki integration; reuses a known-working component.
- **Avatar fetching reuses existing pattern.** RepoVault already handles GitHub user avatars elsewhere (collections, AI Scout chat); same URL pattern, same cache.
- **Theme tokens must be consumed by Pixi.** Pixi renderer needs to read CSS custom properties / theme JSON at init (and re-init on theme change). Don't hardcode hex values. This is the biggest "custom work" for the Pixi integration beyond vanilla rendering.
- **Classification-as-color, author-color-coding, and recency-dimming all conflict.** They fight for the dot's color channel. v0.1 uses lane-color for dots (semantic: branch identity) and a separate badge for classification. v0.2 resolves the color-channel question.

---

## MVP Definition

### Launch With (v0.1 — this milestone)

- [ ] Per-repo graph page at `/repo/[owner]/[name]/graph`
- [ ] GraphQL commit-history sync into Prisma (paginated, stale-while-revalidate)
- [ ] Pixi.js canvas renderer: dots on lanes, curved merge strokes, color per lane
- [ ] Viewport virtualization (render only visible commits + padding)
- [ ] Pan (drag) and zoom (wheel / pinch) controls
- [ ] Branch chip labels (floating, near HEAD of each branch, lane-colored)
- [ ] Tag chip labels (visually distinct from branches)
- [ ] Commit rows beside lanes (SHA short, subject, author name, avatar/initials, relative date)
- [ ] AI classification type badge on each commit row (inline pill, type only)
- [ ] Click commit → slide-in drawer (reuse v1.1 pattern) with: full message, author, parents, file list, stats, type badge, domain badges, copy-SHA button
- [ ] Hover commit → tooltip with subject + author + date
- [ ] Loading states (initial sync skeleton with progress, incremental silent)
- [ ] Error states (network, rate-limit-with-retry-time, empty repo)
- [ ] Theme integration (reads from existing theme tokens; works across all 6 themes)
- [ ] `enableAiExplanations` setting (default OFF) — on-demand 1-line AI summary in drawer when ON
- [ ] Esc closes drawer
- [ ] Selected commit SHA persisted in URL (`?c=sha`) — minimal version of v0.4's shareable URL

### Add After Validation (v0.2 — next)

- [ ] Filters: by author, by date range, by classification type, by domain, by file path
- [ ] Full-text commit search
- [ ] SHA-prefix jump-to-commit
- [ ] PR overlay (mark commits that are PR heads, show PR number chip)
- [ ] Classification-as-color (recolor dots by AI label; opt-in toggle)
- [ ] Ancestor/descendant highlighting on selected commit

### Future Consideration (v0.3 — multi-repo)

- [ ] Global multi-repo graph across a collection
- [ ] Collection picker for graph scope
- [ ] Swim lanes per repo
- [ ] Cross-repo commit correlation (same author, same day, linked PRs)

### Future Consideration (v0.4 — polish)

- [ ] Animations (commits sliding in on sync, drawer transitions)
- [ ] Full keyboard navigation (j/k, arrow keys, /,  Esc, Enter)
- [ ] Shareable URL with full state (selected + zoom + pan + filters)
- [ ] Minimap
- [ ] Performance profiling pass targeting 10k+ commits at 60 FPS

---

## Feature Prioritization Matrix (v0.1 scope only)

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Graph renderer (dots + curves + lanes) | HIGH | MEDIUM | **P1** |
| Viewport virtualization | HIGH (on 2k+ repos) | MEDIUM-HIGH | **P1** |
| Commit drawer | HIGH | MEDIUM | **P1** |
| Pan / zoom | HIGH | LOW-MEDIUM | **P1** |
| Branch + tag chips | HIGH | LOW-MEDIUM | **P1** |
| Author avatars | MEDIUM | LOW | **P1** |
| AI classification type badge (inline) | HIGH (the differentiator) | MEDIUM | **P1** |
| AI classification batch pipeline | HIGH | MEDIUM-HIGH | **P1** |
| Domain badges (in drawer) | MEDIUM | LOW (marginal over type badges) | **P1** |
| Loading + error states | HIGH | LOW | **P1** |
| Theme integration | HIGH | LOW-MEDIUM | **P1** |
| Hover tooltip | MEDIUM | LOW | **P2** |
| Copy-SHA button | LOW | LOW | **P2** |
| Selected-SHA in URL | MEDIUM | LOW | **P2** |
| `enableAiExplanations` setting + on-demand summary | MEDIUM (niche; default OFF) | LOW-MEDIUM | **P2** |
| Ref tooltip (branch chip hover) | LOW | LOW | **P3** |
| Ancestor/descendant highlighting | MEDIUM | MEDIUM-HIGH | **DEFER (v0.2)** |
| Minimap | LOW (at v0.1 scale) | MEDIUM | **DEFER (v0.4)** |
| SHA-prefix search | MEDIUM | LOW-MEDIUM | **DEFER (v0.2)** |
| Classification-as-color | HIGH | LOW (once badges exist) | **DEFER (v0.2)** |
| Filters | HIGH | HIGH | **DEFER (v0.2)** |
| PR overlay | HIGH | MEDIUM | **DEFER (v0.2)** |
| Multi-repo graph | HIGH | HIGH | **DEFER (v0.3)** |
| Animations | MEDIUM | MEDIUM | **DEFER (v0.4)** |
| Keyboard nav | MEDIUM | MEDIUM | **DEFER (v0.4)** |
| Any write action | N/A | N/A | **NEVER (scope)** |
| Live diff viewer in drawer | MEDIUM | HIGH (rebuild) | **NEVER — link to v1.1 file viewer** |

**Priority key:**
- **P1**: Must ship in v0.1. The feature is broken without it, OR it is the stated differentiator.
- **P2**: Should ship in v0.1 because cheap + noticeable.
- **P3**: Ship if time. Cut without apology.
- **DEFER**: Explicitly v0.2/v0.3/v0.4. Do not build now.

---

## Competitor Feature Analysis

| Feature | GitKraken Desktop | VSCode Git Graph (mhutchie) | GitLens Commit Graph | Fork | GitHub.com Commit History | GitGowen v0.1 Approach |
|---------|-------------------|-----------------------------|----------------------|------|---------------------------|-------------------------|
| Rendering tech | Native | DOM/SVG (webview) | DOM/SVG | Native | HTML list (no graph) | **Pixi.js WebGL canvas** (chosen for 2k+ perf without native) |
| Lane-colored dots | Yes | Yes | Yes | Yes | N/A | Yes |
| Curved merge strokes | Yes | Yes | Yes | Yes | N/A | Yes |
| Branch chips | Yes (pinned left for main) | Yes (inline with commit) | Yes (floating) | Yes | Yes (dropdown only) | Yes (**pin long-lived branches to leftmost lane** — copy GitKraken) |
| Tag chips | Yes | Yes | Yes | Yes | No | Yes |
| Author avatars | Yes | Optional (issue #388) | Yes | Yes | Yes | Yes (avatar + initials fallback) |
| Click-for-detail | Drawer/panel | Inline expand | Panel | Split pane | New page | Slide-in drawer (reuse v1.1) |
| AI commit classification | Limited (GitLens AI add-on) | No | GitLens AI (opt-in) | No | No | **Yes — first-class, batch-classified, always-on** |
| AI 1-line summary on-demand | GitLens AI (opt-in) | No | Yes (opt-in) | No | No | Yes (opt-in, default OFF) |
| Virtualized rendering | Yes | Pagination (load-more) | Yes | Yes | Pagination | Yes (viewport virtualization) |
| Handles 10k+ commits | Yes (excellent) | Yes (with load-more) | Yes | Yes (excellent, native) | Yes (pagination) | Target: usable at 10k, smooth at 2k |
| Write actions (rebase etc.) | Yes | Yes | Yes | Yes | No | **No — scope boundary, read-only** |
| Minimap | GitLens has experimental | No | Yes (experimental) | No | No | No (defer v0.4) |
| Filters | Yes | Yes | Yes | Yes | Yes (basic) | No (defer v0.2) |
| Multi-repo graph | No | No | No | No | No | No in v0.1 — but planned v0.3, **this will be the real differentiator** |

### Where GitGowen v0.1 Wins

1. **AI classification is always-on and first-class.** Others treat it as an optional AI feature. GitGowen makes it native grammar of the graph.
2. **Web-based with synthwave aesthetic.** Everyone else is desktop-native and corporate-looking. Brand match matters for RepoVault users.
3. **Integrates into an existing curation UX.** GitKraken/Fork/etc. are commit-centric; RepoVault is collection-and-curation-centric. GitGowen inherits all that context (tags, collections, notes, comparisons) without rebuilding.

### Where GitGowen v0.1 Does NOT Win (and that's OK)

1. **Raw rendering speed.** GitUp's 40k-in-1s bar is a native-code achievement. Pixi on 2k commits is the right tradeoff.
2. **Write operations.** RepoVault doesn't do these; GitKraken owns this space.
3. **Filters and search.** v0.2 closes this gap. Ship v0.1 without them and accept the criticism.

---

## Risk Register (v0.1-specific feature risks)

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Pixi.js + theming integration takes longer than expected | MEDIUM | MEDIUM | Prototype theme-token-to-Pixi-color mapping in Phase 1. Don't defer to late phase. |
| AI classifier latency on large initial sync (e.g., 2k commits × classification time) | MEDIUM | MEDIUM | Show graph immediately, classifications fill in progressively. "Classifying…" shimmer. Don't block render on classification. |
| AI classifier accuracy is inconsistent for ambiguous commits | HIGH | LOW-MEDIUM | Confidence threshold + visual cue (opacity / dashed). Ship with known imperfect taxonomy; iterate in v0.2. |
| DAG layout algorithm edge cases (octopus merges, orphan branches, rebased history) | MEDIUM | MEDIUM | Reference pvigier's algorithm walkthrough. Test against known-complex repos (linux kernel excerpt, react repo slice). |
| 10k+ commit repos unusable | LOW-MEDIUM | HIGH if hit | Virtualization from day one. Benchmark on react/Next.js-sized repo early. If unsalvageable, cap graph to N most recent commits + "load more" like VSCode Git Graph. |
| GraphQL rate limits during initial sync | MEDIUM | MEDIUM | Existing ETag caching helps. Paginate at 100/page. Progress + retry-after surfaced in UI. Sync worker already handles this for other features. |
| Branch/tag chip overlap when many refs share a commit | HIGH | LOW | Stack chips vertically. Show first 3 + "+2 more" with click-to-expand. Standard pattern. |

---

## Sources

### Commit Graph Competitors (HIGH confidence)
- [GitKraken Commit Graph](https://www.gitkraken.com/features/commit-graph)
- [GitLens Commit Graph (GitKraken Help)](https://help.gitkraken.com/gitlens/gl-commit-graph/)
- [GitKraken Desktop Interface](https://help.gitkraken.com/gitkraken-desktop/interface/)
- [VSCode Git Graph extension (mhutchie) — Marketplace](https://marketplace.visualstudio.com/items?itemName=mhutchie.git-graph)
- [VSCode Git Graph — DeepWiki architecture](https://deepwiki.com/mhutchie/vscode-git-graph/3.1-git-graph-view)
- [Git Graph is now built into VSCode 1.93 (Medium)](https://medium.com/@1chooo/say-goodbye-to-git-graph-in-vscode-a-new-era-of-source-control-visualization-0eda7439fa17)
- [Best Git GUI Clients 2025 — comparison of GitKraken, SourceTree, Fork, Tower](https://dev.to/_d7eb1c1703182e3ce1782/best-git-gui-clients-in-2025-gitkraken-sourcetree-fork-and-more-compared-4gjd)
- [Tower vs Sourcetree comparison](https://www.git-tower.com/compare/sourcetree)
- [Best tools for visualizing Git commit history (GitKraken roundup)](https://www.gitkraken.com/answers/best-tools-for-visualizing-git-commit-history)

### Commit Graph Algorithms & Rendering (HIGH confidence)
- [Commit Graph Drawing Algorithms — pvigier](https://pvigier.github.io/2019/05/06/commit-graph-drawing-algorithms.html) — DAG layout algorithms, virtualization rationale
- [CommitGraph — React OSS reference implementation](https://github.com/liuliu-dev/CommitGraph)
- [Tools to visualize git history — Livable Software](https://livablesoftware.com/tools-to-visualize-the-history-of-a-git-repository/) — references GitUp rendering 40k commits <1s
- [Supercharging the Git Commit Graph — Azure DevOps Blog](https://devblogs.microsoft.com/devops/supercharging-the-git-commit-graph/)

### Pixi.js Performance (HIGH confidence)
- [Pixi.js v8 Performance Tips (official)](https://pixijs.com/8.x/guides/concepts/performance-tips)
- [Pixi.js v4 Performance Tips (GitHub Wiki)](https://github.com/pixijs/pixijs/wiki/v4-Performance-Tips)
- [Casey Primozic: Pixi.js Optimizations](https://cprimozic.net/notes/posts/pixi-js-optimizations/)
- [Pixi.js Pan & Zoom examples (anvaka)](http://anvaka.github.io/ngraph/examples/pixi.js/03%20-%20Zoom%20And%20Pan/)
- [PixiJS zoom/pan perf discussion #8446](https://github.com/pixijs/pixijs/discussions/8446)

### Conventional Commits Taxonomy (HIGH confidence)
- [Conventional Commits v1.0 spec](https://www.conventionalcommits.org/en/v1.0.0/)
- [commitlint (conventional-changelog)](https://github.com/conventional-changelog/commitlint)
- [commitlint.js.org](https://commitlint.js.org/)
- [Conventional Commits Cheatsheet](https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13)
- [Commit Message Best Practices — Commitizen](https://commitizen-tools.github.io/commitizen/tutorials/writing_commits/)

### AI Commit Classification & Summarization (MEDIUM-HIGH confidence)
- [LLMs for Commit Messages — Survey (MDPI 2025)](https://www.mdpi.com/2073-431X/14/10/427)
- [Using LLMs for Commit Message Generation (arXiv 2401.05926)](https://arxiv.org/html/2401.05926v2)
- [AI-Powered Commit Explorer APCE (arXiv 2507.16063)](https://arxiv.org/html/2507.16063v1)
- [Tag that issue: API-domain labels — ResearchGate](https://www.researchgate.net/publication/369791735_Tag_that_issue_Applying_API-domain_labels_in_issue_tracking_systems) — 84% precision / 78.6% recall for domain classification
- [LLM Batch Processing: Handling Large-Scale Inference Jobs (reintech.io)](https://reintech.io/blog/llm-batch-processing-handling-large-scale-inference-jobs-efficiently)
- [OpenAI Latency Optimization Guide](https://developers.openai.com/api/docs/guides/latency-optimization)
- [Anatomy of a High-Throughput LLM Inference System — vLLM Blog](https://blog.vllm.ai/2025/09/05/anatomy-of-vllm.html)

### Minimap / Advanced Features (MEDIUM confidence)
- [GitLens minimap experimental (discussion #2477)](https://github.com/gitkraken/vscode-gitlens/discussions/2477)
- [Commit Graph — Awesome Graphs for Stash (ancestors/descendants UX)](https://docs.stiltsoft.com/pages/releaseview.action?pageId=7012752)

---

*Feature research for: GitGowen v0.1 — per-repo commit graph inside RepoVault*
*Researched: 2026-04-18*
