# Phase 23: GitGowen Layout Engine - Context

**Gathered:** 2026-07-09
**Status:** Ready for planning

<domain>
## Phase Boundary

A pure-TS, framework-free layout engine in `src/lib/graph/layout/` that turns `{commits, parents, refs}` into deterministic lane positions (`{positions, edges, laneCount}`), persisted to the existing `CommitLayout` table, and driven entirely off Vitest fixtures (no runtime DB access). This is the former v1.2 Phase 18 (LAYOUT-01…09), executed on the hardened Phase 20–22 base.

**In scope:** the lane-packing algorithm (topological sort, first-parent trunk preservation, closed-lane reuse, octopus/orphan support), deterministic output, `CommitLayout` persistence with resync preservation, `layoutVersion` invalidation, and the fixture suite.

**Out of scope (Phase 24):** any Pixi/React rendering, pan/zoom, theming, the commit drawer, `?c={sha}` URL state, and applying pixel spacing to positions. This phase produces data the Phase 24 renderer consumes.

</domain>

<decisions>
## Implementation Decisions

The requirements (LAYOUT-01…09) already lock the algorithm shape and the success criteria. Discussion focused only on the seams and policies the requirements leave open.

### Resync Stability Policy
- **D-01:** **Lock-and-append + reclaim freed lanes.** On resync, persisted *reachable* commits keep their stored `x/y/laneIdx` untouched (byte-stable). Only new tip commits AND the force-push-reconciled range recompute. Lanes freed by now-unreachable commits become reusable for new branches — so the graph stays minimal-width without reshuffling existing history. This is the resolution of the previously-flagged open question (`.planning/research/SUMMARY.md` line 213: "lock-and-append vs recompute") and directly satisfies success criterion 5 + pitfall #4. Reclaiming a freed lane only affects *new* commits placed into it; existing reachable positions never move.

### Coordinate Output Contract (seam to Phase 24)
- **D-02:** **Grid units + exported spacing hints.** The engine emits abstract grid coordinates — `laneIdx` (int) and a topological row index (int) — and `CommitLayout.x/y` store these raw grid indices, NOT pixels. The engine additionally exports its recommended spacing constants (e.g., column width / row height) as plain framework-free data; Phase 24's Pixi renderer applies or overrides them. This keeps the engine resolution-independent and honors the zero-Pixi/React rule: spacing tweaks never re-persist layout data or force a `layoutVersion` bump.
- **D-02a:** The spacing-hint constants must live in a framework-free module so they can be exported from `src/lib/graph/layout/` without violating LAYOUT-01's zero-Pixi/React import constraint.

### Version Invalidation
- **D-03:** **Wire `layoutVersion` now, following the `classifyingVersion` pattern.** Introduce a single-source-of-truth `LAYOUT_VERSION` const in a dedicated leaf module (mirrors Phase 21's `src/lib/graph/classifier/version.ts`, which broke an import cycle by being a leaf). Persisted rows stamp `LAYOUT_VERSION` on write; on read, any row with `layoutVersion < LAYOUT_VERSION` is treated as stale and recomputed (then D-01 lock-and-append applies to the rest). Bumping the const = a clean, one-time full recompute — the escape hatch for lock-and-append when the packing algorithm itself changes.

### Unreachable Commit Handling
- **D-04:** **Lay out unreachable commits + flag them.** The engine positions force-push-orphaned (`unreachable=true`, from Phase 21 reachability) commits too — as off-trunk weakly-connected bands — and marks each such position with an `unreachable` flag in the output. Phase 24's "Show rewritten history" toggle (pitfall #2: default-hidden) then filters purely on that flag with no re-layout. Flagged-dead commits do not block lane reuse (consistent with D-01).

### Claude's Discretion
Left to researcher/planner — these are algorithm details, not vision choices:
- Exact octopus-merge edge routing (LAYOUT-06 requires `max(N,2)` lane-width reservation and no crash/dropped edges; the specific routing is open).
- How orphan bands are spatially separated (vertical gap vs offset) — LAYOUT-07 requires "separate weakly-connected bands"; the arrangement is open.
- Edge representation shape in the `edges` output collection.
- Precise fixture construction (LAYOUT-09 fixes the five scenarios: linear, single-merge, octopus, orphan, force-pushed range).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase spec & requirements
- `.planning/ROADMAP.md` §"Phase 23: GitGowen Layout Engine" — goal, description, 5 success criteria (canonical).
- `.planning/ROADMAP.md` §"Phase 18: Pure-TS Layout Engine" — the fuller former-v1.2 spec this phase re-sequences (octopus `max(N,2)` lane-width, pvigier-style lane-packer, parallelization notes).
- `.planning/REQUIREMENTS.md` LAYOUT-01…LAYOUT-09 — the nine locked requirements.

### Design constraints & pitfalls
- `.planning/research/SUMMARY.md` §"Top 10 Pitfalls" #4 — non-deterministic layout → reshuffle; the `(committerDate DESC, sha ASC)` tiebreaker + first-parent-follows-trunk + `CommitLayout` persistence + Vitest snapshot design constraint.
- `.planning/research/SUMMARY.md` §"Top 10 Pitfalls" #2 — force-push orphans / `unreachable=true` / UI default-hide-with-toggle (governs D-04).
- `.planning/research/SUMMARY.md` line 213 — the "lock-and-append vs recompute" open question resolved by D-01.

### Existing code the engine builds on
- `prisma/schema.prisma` §`model CommitLayout` (lines ~508–518) — `repoId, commitSha, x, y, laneIdx, layoutVersion @default(1)`, composite `@@id([repoId, commitSha])`, cascade FK to `Commit`.
- `src/lib/graph/types.ts` — framework-free shared DTOs (`GitHubCommit`, `GitHubBranch`, `GitHubTag`); the layout input types extend/consume these.
- `src/lib/graph/classifier/version.ts` — the `classifyingVersion` leaf-module precedent D-03 mirrors.
- `src/lib/graph/sync/reachability.ts` — source of the `unreachable` signal D-04 flags.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/graph/types.ts`: existing framework-free DTO home — layout input/output types belong here or in a sibling module under `src/lib/graph/layout/`, importing these commit/parent/ref shapes.
- `CommitParent` join table with `parentIndex`: `parentIndex=0` is the first parent — the basis for LAYOUT-04 first-parent trunk preservation.
- `CommitLayout` schema already exists with exactly the needed columns (`x, y, laneIdx, layoutVersion`) — no migration expected unless the output contract needs an added column (e.g., persisting the `unreachable` flag or a row index distinct from `y`).
- The `classifier/version.ts` leaf-module + staleness-on-read pattern (Phase 21) is a direct template for D-03's `LAYOUT_VERSION`.

### Established Patterns
- **Zero-framework-import discipline** (LAYOUT-01): `src/lib/graph/` already keeps `types.ts` free of Prisma/React/Pixi; the layout module must too, enforced by a lint rule or import-graph test (success criterion 4).
- **Deterministic-version const breaking import cycles**: `version.ts` is imported+re-exported by `classifier.ts` — replicate for `LAYOUT_VERSION`.
- **Vitest fixtures over DB**: sync tests already split fully-mocked (`orchestrator.test.ts`) from real-DB fixtures (`fork-after-upstream.test.ts`); this phase is fixture-only per the spec.

### Integration Points
- **Input:** `{commits, parents, refs}` sourced from `Commit` / `CommitParent` / `Branch` / `Tag` rows (Phase 16/21 schema) — but the engine takes them as plain DTOs, not via DB access.
- **Persistence out:** writes `CommitLayout` rows keyed `(repoId, commitSha)`.
- **Consumer (Phase 24):** `useGraphLayout()` memoized hook → Pixi scene; the D-02 grid-units + spacing-hints contract is the exact seam Phase 24 D1 (Pixi shell) starts against.

</code_context>

<specifics>
## Specific Ideas

- Follow the **pvigier-style lane-packer** approach named in the spec (referenced in ROADMAP former Phase 18 and research). Not d3-dag — d3-dag was explicitly rejected in v1.2 research (freezes at target scale, issue #68).
- Output must be **byte-identical across runs** and locked by a Vitest **snapshot** test spanning all five fixtures (LAYOUT-02/09, success criterion 1).

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. All rendering/interaction concerns (pan/zoom, theming, drawer, URL state, real-repo UAT) are already scoped to Phase 24 by the roadmap, not deferred backlog.

</deferred>

---

*Phase: 23-gitgowen-layout-engine*
*Context gathered: 2026-07-09*
