---
title: "Stale Orchestrator State After Agent Death"
aliases: [stale-task-notifications, dead-agent-state, orchestrator-last-known-view]
tags: [ai-agents, orchestration, distributed-systems, session-management, debugging]
sources:
  - "daily/2026-07-07.md"
created: 2026-07-07
updated: 2026-07-07
---

# Stale Orchestrator State After Agent Death

When AI coding agents are terminated by session-limit kills, the orchestrator wrapper that spawned them may continue reporting its last-known view of agent status rather than polling live state. This produces misleading notifications such as "agent 21-02 is still running" when the agent is already dead. The correct recovery protocol is to cross-reference the live TaskList (which will be empty after a kill) and the git working tree state (which shows actual uncommitted changes) rather than trusting the orchestrator's summary.

## Key Points

- Orchestrator wrappers report last-known state, not live state — after a session-limit kill, their status claims are stale
- The live TaskList is the ground truth for whether agents are actually running; an empty TaskList definitively indicates all agents are dead
- Working tree state (`git status`, `git diff`) is the ground truth for what work was actually completed before the kill
- Stale notifications create a false sense that work is in progress, delaying recovery and potentially causing the operator to wait for agents that will never finish
- The same pattern applies to any distributed agent system where the coordinator and workers can be killed independently

## Details

In a GSD multi-agent execution model, the orchestrator spawns executor agents for each plan in a wave, monitors their progress via task notifications, and coordinates transitions between waves. The orchestrator maintains an internal model of each agent's state (spawned, running, completed, failed). When a session-limit kill terminates all processes, the orchestrator's internal state freezes at its last update — it has no opportunity to observe the agents' deaths and update accordingly.

If the user resumes work in a new session, any residual state from the orchestrator (such as cached notifications or logged status messages) will reflect the pre-kill state. In RepoVault's Phase 21 recovery, the old orchestrator claimed 21-02 was "still running" based on its last notification. The actual situation was: the TaskList was empty (no running agents), and the working tree contained uncommitted changes from 21-02's partially completed work. Trusting the orchestrator's claim would have meant waiting indefinitely for a dead agent.

The general lesson extends beyond AI agent orchestration to any system where a coordinator tracks worker state through periodic updates rather than shared state or heartbeats. When the coordinator itself is killed and restarted, its in-memory state is lost, and any persisted state reflects a point-in-time snapshot that may not include the workers' final state transitions. The reliable recovery signal is always the durable output (files on disk, database rows, git commits) rather than the coordinator's view of progress.

## Related Concepts

- [[concepts/agent-session-limit-recovery]] - The full recovery workflow that begins after recognizing stale state
- [[concepts/plan-file-scope-thresholds]] - Small, well-scoped tasks make recovery easier because each task's completion state is independently verifiable

## Sources

- [[daily/2026-07-07.md]] - Phase 21 Wave 1 recovery: orchestrator wrapper falsely claimed 21-02 was "still running" after session-limit kill; reconciled by checking empty TaskList + uncommitted working tree diffs
