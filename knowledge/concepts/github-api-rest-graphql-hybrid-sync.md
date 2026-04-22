---
title: "GitHub API Hybrid Sync: REST Bulk + GraphQL Enrichment"
aliases: [rest-graphql-hybrid, bulk-sync-strategy, github-sync-pattern]
tags: [github-api, rest, graphql, sync, data-architecture]
sources:
  - "daily/2026-04-18.md"
created: 2026-04-18
updated: 2026-04-18
---

# GitHub API Hybrid Sync: REST Bulk + GraphQL Enrichment

When syncing GitHub commit data for visualization, a hybrid strategy using REST for bulk initial load and GraphQL for selective enrichment outperforms either API surface used alone. REST endpoints provide faster, paginated bulk access to commit metadata, while GraphQL allows targeted fetching of relational data (e.g., pull request associations) without over-fetching.

## Key Points

- REST bulk sync is faster for initial load of commit data — simpler pagination, fewer rate-limit concerns, and better caching behavior
- GraphQL enrichment handles relational queries (e.g., which PR a commit belongs to) that would require multiple REST round-trips
- The tension between REST-only and GraphQL-only was resolved during research by recognizing each API's strength maps to a different phase of the sync lifecycle
- Incremental sync cadence remains an open design question: tab-open trigger, fixed interval (e.g., 5 minutes), or on-demand refresh
- GitHub API pagination behavior differs between REST (Link headers, per-page limits) and GraphQL (cursor-based), requiring distinct pagination handling for each path

## Details

The research phase for RepoVault's commit graph feature (v1.2 "GitGowen") surfaced a fundamental architectural tension: whether to use GitHub's REST API or GraphQL API for syncing commit data. REST provides straightforward paginated access to commit lists with well-understood rate limiting and ETags for conditional requests. GraphQL offers precise field selection and the ability to traverse relationships (commit → pull request → reviews) in a single query, but has its own rate-limit budget (point-based) and more complex error handling.

The resolution was to use each API where it excels. The initial bulk sync — pulling all commits for a repository — uses REST because it handles large paginated result sets efficiently and benefits from HTTP caching. Once the commit data is local, GraphQL enrichment queries fetch additional context: PR associations, review status, and other relational data that would require N+1 REST calls. This two-phase approach minimizes both API calls and data transfer while keeping the local data model rich enough for the commit graph visualization.

This pattern generalizes beyond GitHub: any API surface that offers both a bulk list endpoint and a flexible query endpoint benefits from using bulk access for the initial sweep and targeted queries for enrichment. The key insight is that "which API to use" is not a global decision but a per-operation decision based on the shape of the data being fetched.

## Related Concepts

- [[concepts/pixi-js-commit-graph-rendering]] - The visualization layer that consumes the synced commit data
- [[concepts/force-push-reconciliation-git-graphs]] - Force-push handling that depends on accurate sync of rewritten commit history

## Sources

- [[daily/2026-04-18.md]] - Research phase resolved REST-vs-GraphQL tension; decision locked as REST-first bulk + GraphQL enrichment for PRs
