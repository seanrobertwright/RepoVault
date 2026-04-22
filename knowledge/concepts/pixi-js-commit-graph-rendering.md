---
title: "Pixi.js for Commit Graph DAG Rendering"
aliases: [pixi-commit-graph, webgl-dag-visualization, pixi-js-git-graph]
tags: [pixi-js, webgl, dag, git, visualization, rendering]
sources:
  - "daily/2026-04-18.md"
created: 2026-04-18
updated: 2026-04-18
---

# Pixi.js for Commit Graph DAG Rendering

Pixi.js was selected as the rendering engine for RepoVault's commit graph visualization, providing WebGL-accelerated rendering of directed acyclic graphs (DAGs) representing git commit history. The choice enables viewport virtualization for large repositories, smooth scrolling/panning, and efficient rendering of thousands of commit nodes with branch/merge lines.

## Key Points

- Pixi.js provides WebGL-accelerated 2D rendering, essential for smooth interaction with commit graphs containing thousands of nodes
- DAG layout algorithms compute x/y positions for commit nodes based on parent-child relationships and branch structure
- Viewport virtualization limits rendering to visible nodes, enabling performance with large repositories (2k+ commits as initial render cap)
- The layout engine (Phase 18) was designed as parallelizable work alongside the data layer (Phase 16) because it has no runtime dependency on synced data — only on the DAG data model
- A `?c=sha` URL parameter was approved as a differentiating feature for deep-linking to specific commits in the graph view

## Details

Git commit history forms a directed acyclic graph where each commit points to one or more parents. Visualizing this structure requires two distinct computational steps: layout (assigning 2D coordinates to each node such that the graph is readable) and rendering (drawing the nodes and edges efficiently). Pixi.js handles the rendering step, while a dedicated layout engine computes the spatial arrangement.

The choice of Pixi.js over DOM-based rendering (e.g., SVG or HTML elements) was driven by scale requirements. DOM-based approaches struggle with thousands of elements due to layout reflow and paint costs. Pixi.js renders to a WebGL canvas, bypassing the DOM entirely for the graph content. This enables viewport virtualization: only commits visible in the current scroll/pan position are rendered, with off-screen nodes culled. The initial render cap of approximately 2,000 commits (with the exact policy — hard limit vs. setting vs. scroll-triggered loading — still an open question) ensures responsive first paint even for large repositories.

The architecture separates the layout engine from the data sync layer, allowing parallel development. The layout engine operates on a `CommitLayout` data structure that can be computed from the commit DAG model independently of whether that data came from a REST sync, GraphQL query, or local cache. This separation also enables layout invalidation policies — for example, when a commit is marked `unreachable=true` after a force-push, the layout must be recomputed, but the invalidation policy (immediate vs. lazy) is a layout concern, not a data concern.

## Related Concepts

- [[concepts/github-api-rest-graphql-hybrid-sync]] - The data sync strategy that feeds commit data into the graph visualization
- [[concepts/force-push-reconciliation-git-graphs]] - Force-push handling that requires layout recomputation when commits become unreachable
- [[concepts/milestone-scope-creep-without-auditing]] - The v1.2 milestone planning that selected Pixi.js was informed by lessons from v1.1's unaudited scope expansion

## Sources

- [[daily/2026-04-18.md]] - Research covered Pixi.js, DAG layout algorithms, and viewport virtualization as part of v1.2 "GitGowen" milestone initialization
