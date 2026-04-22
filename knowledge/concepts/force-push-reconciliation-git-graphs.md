---
title: "Force-Push Reconciliation in Git Graph Visualization"
aliases: [force-push-handling, commit-rewrite-reconciliation, unreachable-commits]
tags: [git, force-push, visualization, data-integrity, sync]
sources:
  - "daily/2026-04-18.md"
created: 2026-04-18
updated: 2026-04-18
---

# Force-Push Reconciliation in Git Graph Visualization

When visualizing git commit history, force-pushes create a reconciliation challenge: commits that were previously part of the graph become unreachable after a branch is rewritten. A commit graph visualization must detect these orphaned commits, mark them appropriately (e.g., `unreachable=true`), and decide whether to display them, hide them, or offer a UI toggle. This was identified as a key differentiator for RepoVault's commit graph feature.

## Key Points

- Force-pushes rewrite branch history, making previously synced commits unreachable from any branch tip
- The sync layer must detect commits that exist locally but are no longer reachable from remote refs, and flag them rather than silently deleting them
- Layout invalidation is required when commits transition to unreachable — the DAG structure changes and node positions must be recomputed
- The `CommitLayout` invalidation policy for `unreachable=true` transitions is an open design question (immediate recompute vs. lazy invalidation)
- Displaying force-push history is a differentiating feature that most git graph tools omit, providing forensic value for understanding branch rewrites

## Details

In a standard git workflow, force-pushes occur when a developer rewrites history (via rebase, amend, or reset) and pushes the rewritten branch to the remote. The old commits still exist in the repository's object store until garbage collection, but they are no longer reachable from any branch or tag ref. For a commit graph visualization that maintains a local sync of commit data, this creates a state where the local database contains commits that no longer appear in the remote's ref graph.

The reconciliation process must compare locally stored commits against the current state of remote refs. Commits that are present locally but not reachable from any remote ref are candidates for the `unreachable` flag. This is distinct from simply deleting them — preserving unreachable commits with metadata about when they became unreachable and which branch they previously belonged to provides forensic value. Users can see that a branch was force-pushed, what the old history looked like, and when the rewrite happened.

The layout engine must respond to unreachable transitions. When a commit's `unreachable` flag changes, the DAG topology effectively changes (the node may be removed from the visible graph or rendered differently), requiring a layout recomputation. The policy for this invalidation — whether to recompute immediately on sync, lazily on next render, or on explicit user action — affects both performance and UX. Immediate recomputation ensures the graph is always accurate but may cause layout shifts during background syncs.

## Related Concepts

- [[concepts/github-api-rest-graphql-hybrid-sync]] - The sync layer responsible for detecting force-pushed commits during incremental sync
- [[concepts/pixi-js-commit-graph-rendering]] - The rendering layer that must handle layout invalidation when commits become unreachable

## Sources

- [[daily/2026-04-18.md]] - Force-push reconciliation approved as a differentiating feature for v1.2 "GitGowen"; CommitLayout invalidation policy flagged as open design question
