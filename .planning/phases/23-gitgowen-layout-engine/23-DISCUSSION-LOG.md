# Phase 23: GitGowen Layout Engine - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-09
**Phase:** 23-gitgowen-layout-engine
**Areas discussed:** Resync stability policy, Coordinate output contract, Version invalidation, Unreachable commit handling

> Framing note: This phase is unusually spec-locked (LAYOUT-01…09 + 5 precise success criteria + existing `CommitLayout` schema). Discussion was deliberately scoped to the four open seams/policies the requirements leave undecided; the algorithm and architecture were left to the researcher/planner.

---

## Resync Stability Policy

| Option | Description | Selected |
|--------|-------------|----------|
| Lock-and-append + reclaim lanes | Persisted reachable commits keep stored x/y/laneIdx; only new tip + force-push-reconciled range recompute; freed lanes reused. | ✓ |
| Lock everything, never reclaim | Positions frozen forever incl. unreachable; graph only grows wider. | |
| Full recompute each resync | Simplest/deterministic but reshuffles — violates the no-reshuffle goal. | |

**User's choice:** Lock-and-append + reclaim lanes
**Notes:** Resolves the previously-flagged open question (SUMMARY.md line 213). Matches success criterion 5 and pitfall #4. Reclaiming a freed lane only affects new commits placed into it — existing reachable positions never move.

---

## Coordinate Output Contract

| Option | Description | Selected |
|--------|-------------|----------|
| Abstract grid units | Engine emits laneIdx + row index; renderer owns all pixel math. | |
| Baked pixel coordinates | Engine bakes spacing into stored pixel x/y; changing spacing re-persists everything. | |
| Grid + spacing hints | Engine emits grid units AND exports recommended spacing constants as plain data; renderer applies/overrides. | ✓ |

**User's choice:** Grid + spacing hints
**Notes:** `CommitLayout.x/y` store raw grid indices. Spacing-hint constants must live in a framework-free module to honor the zero-Pixi/React rule (LAYOUT-01). This is the seam Phase 24's Pixi shell starts against.

---

## Version Invalidation

| Option | Description | Selected |
|--------|-------------|----------|
| Wire it now, follow classifyingVersion | LAYOUT_VERSION leaf-module const; stamp on persist; staleness-on-read → recompute; bump = one-time full recompute. | ✓ |
| Stamp version=1 only, defer logic | Half-wired column; gap exposed at first algorithm change. | |
| No versioning this phase | Breaks parity with classifyingVersion; no clean invalidation path. | |

**User's choice:** Wire it now, follow classifyingVersion
**Notes:** Mirrors Phase 21's `version.ts` leaf module (broke an import cycle). Provides the clean escape hatch for lock-and-append when the packing algorithm changes.

---

## Unreachable Commit Handling

| Option | Description | Selected |
|--------|-------------|----------|
| Lay out + flag them | Engine positions unreachable commits as off-trunk bands + carries an `unreachable` flag; Phase 24 toggle filters without re-layout. | ✓ |
| Exclude entirely | Toggle would require full re-layout with a different input set each flip. | |
| Separate output collection | Cleaner typing but two code paths for edges/lanes to keep consistent. | |

**User's choice:** Lay out + flag them
**Notes:** Makes the pitfall #2 "Show rewritten history" toggle trivial. Flagged-dead commits don't block lane reuse (consistent with the resync decision).

---

## Claude's Discretion

Left to researcher/planner (algorithm details, not vision choices):
- Exact octopus-merge edge routing (LAYOUT-06 requires `max(N,2)` width + no crash/dropped edges).
- Orphan band spatial separation (vertical gap vs offset) — LAYOUT-07 requires "separate weakly-connected bands".
- Edge representation shape in the `edges` output collection.
- Precise fixture construction (LAYOUT-09 fixes the five scenarios).

## Deferred Ideas

None — discussion stayed within phase scope. All rendering/interaction concerns are already scoped to Phase 24 by the roadmap.
