---
title: "Merge Commit LLM Classification Bypass"
aliases: [merge-bypass, merge-commit-type-inheritance, skip-merge-classification]
tags: [llm, git, classification, merge-commits, cost-optimization]
sources:
  - "daily/2026-04-21.md"
created: 2026-04-21
updated: 2026-04-21
---

# Merge Commit LLM Classification Bypass

In RepoVault's AI commit classification pipeline, all merge commits bypass the LLM entirely. Instead of spending tokens on classifying merges, they inherit the commit type from their first parent. If the first parent is unclassified, the merge defaults to `chore`. This rule applies unconditionally — there is no threshold or heuristic; every commit with more than one parent skips the LLM.

## Key Points

- All merge commits (commits with 2+ parents) are excluded from LLM classification batches
- Merge type is inherited from the first parent's classification; if unclassified, defaults to `chore`
- This is a cost optimization: merge commits rarely carry unique semantic content beyond what their constituent commits already express
- The rule is unconditional — no edge cases, no exceptions, no configuration toggle
- Merge commits are detected structurally (parent count) rather than by message pattern (e.g., "Merge branch...")

## Details

Merge commits in git represent the integration of two or more lines of development. Their content is the combination of their parents' changes, and their commit message is typically auto-generated (e.g., "Merge branch 'feature' into main"). Classifying these through an LLM is wasteful for two reasons: the LLM would see a potentially enormous diff that is just the union of already-classified changes, and the classification result would be semantically redundant with the types already assigned to the individual commits.

The first-parent inheritance strategy leverages git's convention that the first parent of a merge is the branch being merged into (typically the mainline). If a feature branch's commits are classified as `feat`, the merge commit that integrates them inherits `feat` from the first parent. This produces intuitive results for standard workflows. The `chore` fallback for unclassified first parents is conservative — it avoids mislabeling while keeping the type field populated for filtering purposes.

This bypass rule also simplifies the classification pipeline's batch construction. When building 20-commit batches for the LLM, merge commits are filtered out entirely, meaning the batch only contains commits that benefit from LLM analysis. This improves both cost efficiency (fewer tokens per batch) and classification accuracy (the LLM doesn't waste attention on low-signal merge diffs).

## Related Concepts

- [[concepts/llm-commit-classification-pipeline]] - The pipeline that implements this bypass rule during batch construction
- [[concepts/force-push-reconciliation-git-graphs]] - Force-push handling where commit parentage changes, potentially affecting merge detection

## Sources

- [[daily/2026-04-21.md]] - Decided during Phase 17 discuss-phase: "ALL merges bypass LLM (inherit first-parent type, else `chore`)"
