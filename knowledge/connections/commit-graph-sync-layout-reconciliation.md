---
title: "Connection: Sync Strategy, Layout Engine, and Force-Push Reconciliation"
connects:
  - "concepts/github-api-rest-graphql-hybrid-sync"
  - "concepts/pixi-js-commit-graph-rendering"
  - "concepts/force-push-reconciliation-git-graphs"
sources:
  - "daily/2026-04-18.md"
created: 2026-04-18
updated: 2026-04-18
---

# Connection: Sync Strategy, Layout Engine, and Force-Push Reconciliation

## The Connection

The commit graph feature's three core subsystems — data sync, DAG layout, and force-push reconciliation — form a pipeline where each layer's design constraints propagate to the next. The sync strategy determines what data is available and how fresh it is; the layout engine computes visual positions from that data; and force-push reconciliation creates state transitions that ripple backward through both layers.

## Key Insight

These three concerns appear independent at the planning level (they were assigned to separate phases that can partially parallelize), but they share a critical coupling point: the `unreachable` flag. When the sync layer detects a force-push, it marks commits as unreachable. This flag change invalidates the layout engine's cached positions. The layout engine must recompute, and the renderer must animate or transition the visual change. The design decision at each layer — sync cadence, layout invalidation policy, render transition strategy — must be compatible across all three.

The parallelization strategy (Phase 16 data layer alongside Phase 18 layout engine) works precisely because the coupling is through a well-defined data model rather than runtime dependencies. The layout engine can be developed against mock DAG data while the sync layer is being built. But the integration point — what happens when `unreachable=true` arrives from a background sync while the user is viewing the graph — requires all three layers to agree on behavior.

## Evidence

During v1.2 planning, three of the four open design questions directly involve this coupling:
1. Incremental sync cadence (Phase 16) determines how quickly force-push detection occurs
2. `CommitLayout` invalidation policy on `unreachable=true` (Phase 18) determines how the layout responds
3. The 2k-commit render cap (Phase 19) determines whether unreachable commits are even visible to trigger layout changes

Each question appears to be phase-local, but the answers must be mutually consistent. A 5-minute sync cadence with immediate layout invalidation would cause periodic layout shifts. An on-demand sync with lazy invalidation would show stale graphs but avoid disruption. The combination chosen will define the UX character of the feature.

## Related Concepts

- [[concepts/github-api-rest-graphql-hybrid-sync]]
- [[concepts/pixi-js-commit-graph-rendering]]
- [[concepts/force-push-reconciliation-git-graphs]]
