---
title: "LLM Commit Classification Pipeline Design"
aliases: [ai-commit-classifier, commit-type-classification, haiku-commit-batching]
tags: [llm, ai, git, classification, pipeline, structured-output]
sources:
  - "daily/2026-04-21.md"
created: 2026-04-21
updated: 2026-04-21
---

# LLM Commit Classification Pipeline Design

RepoVault's AI commit classifier uses Claude Haiku (`claude-haiku-4-5-20251001`) at temperature 0 to classify git commits by type (feat, fix, chore, refactor, etc.) using a batched pipeline. Commits are processed in 20-commit batches with 4 concurrent workers via p-queue, using 3–5 few-shot examples and strict Pydantic validation with `Literal` enum types. The pipeline operates as a three-state machine: `unclassified` → `classifying` → `classified`.

## Key Points

- Model: `claude-haiku-4-5-20251001` at temperature 0 for deterministic, low-cost classification
- Batching: 20 commits per API call, 4 concurrent batches via p-queue, triggered automatically after `SyncJob=completed`
- Input representation: commit message + file paths + per-file stats only — no diff body; commits with >500 files or >10k lines use top-50 files by lines changed
- Output validation: strict Pydantic schema with `Literal` enums; 1 retry on parse failure, then leave rows NULL + log error
- Three-state machine (`unclassified`/`classifying`/`classified`) tracks classification progress per commit

## Details

The classification pipeline was designed during Phase 17 planning for RepoVault, with the goal of automatically labeling commits with conventional commit types to enable filtering and analytics in the commit graph visualization. The architecture spans three plans: schema + Python API endpoint (17-01), TypeScript orchestrator (17-02), and Settings UI + spend API (17-03).

The input representation was a key design decision. Including full diff bodies would dramatically increase token usage and cost, while commit messages alone lack sufficient context for accurate classification. The compromise — message, file paths, and per-file line-change statistics — provides enough signal for the LLM to infer commit type without the cost of full diffs. For large commits (>500 files or >10k changed lines), only the top 50 files ranked by lines changed are included, keeping the input bounded. All merge commits bypass the LLM entirely, inheriting the first parent's type or defaulting to `chore`.

The failure handling uses a progressive degradation model. On first parse failure (malformed JSON from the LLM), the batch is retried once. If the retry also fails validation, the affected rows are left with NULL classification and the error is logged — no commit is ever assigned an incorrect type due to a parsing error. When the Python classification agent is unreachable, the orchestrator applies exponential backoff, eventually stopping cleanly and surfacing the error to the user rather than retrying indefinitely.

Cost control is enforced at the user level via a `aiDailyCapCents` setting (default $5/day, rolling 24-hour window). A spend indicator is always visible in the side navigation, with a detailed progress bar in the Settings page. This ensures users have continuous visibility into AI feature costs.

## Related Concepts

- [[concepts/merge-commit-llm-bypass]] - The rule that all merge commits skip LLM classification entirely
- [[concepts/rolling-cost-cap-ai-features]] - The per-user daily cost cap that governs the classification pipeline's budget
- [[concepts/github-api-rest-graphql-hybrid-sync]] - The sync layer whose completion triggers classification

## Sources

- [[daily/2026-04-21.md]] - Design decisions made during Phase 17 discuss-phase covering diff representation, model choice, batching strategy, failure handling, and cost caps
