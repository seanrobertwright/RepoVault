---
title: "Plan File-Scope Thresholds for Task Sizing"
aliases: [file-scope-thresholds, task-sizing-heuristics, plan-scope-limits]
tags: [project-management, planning, task-decomposition, gsd, code-migration]
sources:
  - "daily/2026-07-07.md"
created: 2026-07-07
updated: 2026-07-07
---

# Plan File-Scope Thresholds for Task Sizing

When planning multi-file code changes (especially mechanical migrations), file count per task and per plan serves as a reliable proxy for risk and reviewability. Empirical thresholds from GSD plan verification: more than 10 files per task is a warning, and more than 15 files per plan is a blocker that must be split before execution. These thresholds apply even to purely mechanical transforms — the nature of the change does not exempt it from split requirements.

## Key Points

- **>10 files/task** = warning tier: flagged for awareness, acceptable if architecturally justified
- **>15 files/plan** = blocker: must be split before the plan can proceed to execution
- Mechanical transforms (search-and-replace, signature migration) are not exempt — a 22-file task is still too large to verify atomically
- Splitting is most effective along directory boundaries (e.g., `src/app/api/github/*` vs. everything else) with per-half negative-grep verification
- The ideal task count per plan is 2–3; a 4-task plan is acceptable only when dependency ordering requires it

## Details

The file-scope thresholds emerged from GSD plan checker verification during RepoVault's Phase 20 and Phase 21 planning. In Phase 20, a single task (20-04 Task 2) touched 22 files for a `session.accessToken` migration. The plan checker flagged this as a blocker despite the change being mechanical — replacing `session.accessToken` with a `requireAuthWithToken()` helper call across 22 route handlers. The reasoning: even a mechanical change across 22 files is difficult to verify atomically, creates a large blast radius for errors, and makes git bisect less useful if a bug is introduced.

The split resolved the blocker by dividing the 22-file task into two sub-tasks along directory boundaries: Task 2a covered 13 files in `src/app/api/github/*` (reader routes), and Task 2b covered 10 files elsewhere (`chat/*`, `repos/*`, `import/releases`, etc.). Each sub-task had its own `read_first` list, `files` list, and acceptance criteria — specifically, a `grep -rl "session.accessToken"` negative assertion scoped to its directory, making each commit independently verifiable.

The thresholds are not arbitrary — they reflect the practical limits of atomic verification. A reviewer (human or AI) can hold 10 files in working memory and verify consistency across them. Beyond 10, verification becomes statistical rather than exhaustive. Beyond 15, the risk of an undetected inconsistency in the migration grows high enough to justify the overhead of splitting. The per-plan threshold is looser than per-task because plans can contain multiple small, independent tasks. A plan with 15 files across 3 tasks of 5 files each is fine; a plan with 15 files in a single task is not.

## Related Concepts

- [[concepts/directory-boundary-migration-splitting]] - The splitting technique used to bring over-scoped tasks under threshold
- [[concepts/milestone-scope-creep-without-auditing]] - Scope management at the milestone level, complementing task-level scope control

## Sources

- [[daily/2026-07-07.md]] - Phase 20 plan checker flagged 20-04 Task 2 (22 files) as a blocker; Phase 21 plan 21-06 (10 files) accepted as justified; thresholds articulated as >10/task warning, >15/plan blocker
