---
title: "Connection: Agent Recovery, Stale State, and Plan-Aware Verification"
connects:
  - "concepts/agent-session-limit-recovery"
  - "concepts/stale-orchestrator-state-after-agent-death"
  - "concepts/plan-file-scope-thresholds"
sources:
  - "daily/2026-07-07.md"
created: 2026-07-07
updated: 2026-07-07
---

# Connection: Agent Recovery, Stale State, and Plan-Aware Verification

## The Connection

When AI coding agents are killed mid-execution, three concerns interact: the orchestrator reports stale state (masking the problem), the working tree contains orphaned work (creating recovery opportunity), and the plan's acceptance criteria provide the verification framework (enabling safe recovery). Addressing any one concern in isolation leads to either wasted time, blind commits, or abandoned work.

## Key Insight

The three failure modes form a dependency chain that must be resolved in order. First, the operator must recognize that orchestrator notifications are stale — otherwise they wait for dead agents. Second, they must inspect the working tree to discover what work exists — otherwise they assume nothing was accomplished. Third, they must verify the orphaned work against the plan's acceptance criteria — otherwise they commit unverified changes that may be incomplete or contain stray modifications from other sources.

The plan's structure is what makes recovery possible at all. Because each task has explicit `files:` lists and grep-based acceptance criteria, the operator can determine (a) which files belong to the dead agent's scope, (b) whether the task was completed to specification, and (c) whether any files in the working tree fall outside the task scope and should be excluded. Without well-structured plans, recovery devolves into reading diffs and guessing intent.

## Evidence

During RepoVault's Phase 21 Wave 1 recovery:

1. **Stale state masked the kill** — the orchestrator claimed 21-02 was "still running," but the TaskList was empty and no processes were alive
2. **Working tree held recoverable work** — three UI files (`rate-limit-notice.tsx`, `search-client.tsx`, `trending-client.tsx`) were modified but uncommitted
3. **Plan criteria verified the work** — 9/9 grep acceptance criteria passed, `tsc --noEmit` clean, `github.test.ts` 4/4, full suite 278/278, `next build` success
4. **Scope filtering caught a stray** — `auth.ts` had an unrelated change (`secret: AUTH_SECRET ?? NEXTAUTH_SECRET`) that was excluded from the commit because it wasn't in 21-02's `files:` list

If the operator had trusted the stale notifications (concern 1), they would have waited indefinitely. If they had committed all changed files without plan verification (concern 3), they would have included the stray `auth.ts` change. The correct recovery required addressing all three concerns sequentially.

## Related Concepts

- [[concepts/agent-session-limit-recovery]]
- [[concepts/stale-orchestrator-state-after-agent-death]]
- [[concepts/plan-file-scope-thresholds]]
