---
title: "Directory-Boundary Splitting for Mechanical Migrations"
aliases: [migration-splitting, directory-boundary-split, mechanical-migration-decomposition]
tags: [refactoring, code-migration, git, task-decomposition, verification]
sources:
  - "daily/2026-07-07.md"
created: 2026-07-07
updated: 2026-07-07
---

# Directory-Boundary Splitting for Mechanical Migrations

When a mechanical code migration (e.g., replacing `session.accessToken` with a helper call across 20+ files) exceeds file-scope thresholds, the most effective decomposition strategy is to split along directory boundaries. Each resulting sub-task covers a contiguous subtree of the codebase (e.g., `src/app/api/github/*` vs. everything else), with per-half negative-grep verification making each commit independently checkable.

## Key Points

- Directory boundaries provide natural split points that align with code ownership, module boundaries, and filesystem organization
- Each sub-task gets its own `read_first` list, `files` list, and scoped acceptance criteria
- Per-half verification uses negative grep assertions scoped to the sub-task's directory (e.g., `grep -rl "session.accessToken" src/app/api/github/` should return empty)
- Sub-tasks can be ordered sequentially (when later tasks must preserve earlier tasks' guards) or parallelized (when fully disjoint)
- The split preserves git bisect utility: if a bug appears, the offending commit touches at most half the files

## Details

The pattern was developed during RepoVault's Phase 20 planning when a `session.accessToken` → `requireAuthWithToken()` migration needed to touch 22 route handler files. Rather than splitting by file type, by alphabetical grouping, or by change complexity, the split followed the existing directory structure. Task 2a covered all 13 files under `src/app/api/github/*` (the GitHub API reader routes), and Task 2b covered the remaining 10 files across `chat/*`, `repos/*`, `import/releases`, `projects/[id]/repos`, and `user-vault`.

This directory-aligned split has several advantages over alternatives. First, the acceptance criteria are naturally scopeable — a `grep` command with a directory argument verifies one sub-task without being confused by incomplete work in the other sub-task's directory. Second, the files within each directory subtree tend to share patterns and dependencies, so a developer (or agent) working on one sub-task builds context that applies across all its files. Third, when sub-tasks must be ordered (because later files depend on earlier migrations), directory boundaries often align with dependency direction — in this case, Task 2a's `read_first` blocks explicitly preserved guards that 20-01 had already applied to shared files.

The validation model for each sub-task mirrors the full-migration verification but scoped: the negative grep asserts that the old pattern no longer appears in the sub-task's directory, while the full test suite and type-check run against the entire codebase to catch cross-boundary regressions. This two-level verification (scoped assertion + global check) ensures both completeness within the sub-task and correctness across sub-task boundaries.

## Related Concepts

- [[concepts/plan-file-scope-thresholds]] - The thresholds that trigger the need for splitting in the first place
- [[concepts/dependency-ordered-auth-migration]] - The ordering constraints that determine whether split sub-tasks run sequentially or in parallel

## Sources

- [[daily/2026-07-07.md]] - Phase 20 plan revision split 20-04 Task 2 (22 files) into Task 2a (13 files, `src/app/api/github/*`) and Task 2b (10 files, remaining directories); per-half `grep -rl "session.accessToken"` negative assertions verified independently
