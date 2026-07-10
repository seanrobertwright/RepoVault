---
title: "Agent Session-Limit Recovery Patterns"
aliases: [orphaned-agent-work, session-limit-kill-recovery, agent-crash-recovery]
tags: [ai-agents, session-management, git, recovery, verification]
sources:
  - "daily/2026-07-07.md"
created: 2026-07-07
updated: 2026-07-07
---

# Agent Session-Limit Recovery Patterns

When AI coding agents (such as GSD executor agents) are killed mid-flight by session-limit constraints, they leave orphaned uncommitted work in the git working tree. Recovering this work safely requires plan-aware verification against the original task's acceptance criteria — not a blind `git add` of whatever files changed. The key insight is that the agent's intent must be reconstructed from the plan, not inferred from the diff.

## Key Points

- Session-limit kills terminate agents without cleanup, leaving partially complete work uncommitted in the working tree
- Stale task notifications from the orchestrator wrapper may claim agents are "still running" when they are already dead — always cross-reference against the live TaskList and working tree state
- Recovery requires reading the plan's acceptance criteria (grep assertions, type-check, test suite) and verifying the orphaned diff satisfies them before committing
- Only commit files that belong to the dead agent's task scope — stray changes from other sources (e.g., an unrelated `auth.ts` edit) must be excluded
- The verification checklist should match what the agent itself would have run: acceptance-criteria greps, `tsc --noEmit`, relevant test files, and `next build` (or equivalent)

## Details

In a multi-agent execution model, the orchestrator spawns parallel agents for wave-based plan execution. Each agent works on its assigned tasks, stages files, runs verification, and commits. When a session-limit kill occurs, all running agents terminate simultaneously. The orchestrator wrapper — which may be a separate process or a parent context — retains its last-known view of agent status. This last-known view is stale: it reflects the state before the kill, not the current reality. If the orchestrator reports "agent 21-02 is still running," that claim must be validated against the actual TaskList (which will be empty) and the working tree (which may contain uncommitted changes).

The recovery workflow is: (1) ignore all stale notifications; (2) run `git status` and `git diff` to identify what changed; (3) read the relevant plan file (e.g., `PLAN-21-02.md`) to understand what the agent was trying to accomplish; (4) map the uncommitted changes to specific tasks in the plan; (5) run the task's acceptance criteria (typically grep-based assertions, type checking, and test suites); (6) if all criteria pass, commit only the files belonging to that task; (7) update the project state to reflect completed tasks.

The critical discipline is step 6: scoping the commit to only the agent's intended files. In the RepoVault Phase 21 recovery, the working tree contained both the agent's legitimate UI files (`rate-limit-notice.tsx`, `search-client.tsx`, `trending-client.tsx`) and an unrelated `auth.ts` modification. Committing all changed files would have introduced an unverified change. By cross-referencing the plan's `files:` list, the stray change was identified and excluded.

## Related Concepts

- [[concepts/stale-orchestrator-state-after-agent-death]] - The misleading notification problem that compounds recovery difficulty
- [[concepts/plan-file-scope-thresholds]] - Plan structure that enables per-task recovery by keeping tasks small and verifiable

## Sources

- [[daily/2026-07-07.md]] - Phase 21 Wave 1 recovery session: 21-02's UI work orphaned after session-limit kill; verified 9/9 grep criteria, tsc clean, 278/278 tests, next build success before committing only the 3 task-scoped files
