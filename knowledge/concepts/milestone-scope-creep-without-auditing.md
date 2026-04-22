---
title: "Milestone Scope Creep Without Auditing"
aliases: [unaudited-milestones, scope-creep-detection, milestone-audit-gap]
tags: [project-management, milestones, scope-creep, gsd, process]
sources:
  - "daily/2026-04-18.md"
created: 2026-04-18
updated: 2026-04-18
---

# Milestone Scope Creep Without Auditing

When project milestones are not formally audited against their original intent, scope creep can go undetected indefinitely. In RepoVault's v1.1 "UI Consistency" milestone, phases 7 through 15 shipped features far exceeding the stated goal — including a TheGridCN refactor, theme system, security dashboard, and GitHub viewer tabs — without anyone noticing the scope expansion until v1.2 planning began.

## Key Points

- v1.1 "UI Consistency" was never formally closed — it stalled at Phase 15 (9 of 10 plans complete) with last activity on 2026-03-25
- The milestone's actual deliverables massively exceeded its stated scope, but this was invisible without a milestone audit
- The symptom was silent: no build failure, no process error — the milestone simply accumulated more work than its name implied
- GSD provides `/gsd:audit-milestone` and `/gsd:complete-milestone` commands specifically for detecting this drift, but they must be actively invoked
- The decision was to leave v1.1 paused rather than retroactively close it, acknowledging the scope mismatch without blocking forward progress on v1.2

## Details

Scope creep in software projects is well-documented, but the specific failure mode here is instructive: the milestone had clear tooling for auditing (GSD's milestone audit command), yet the audit was never run. The phases were planned and executed successfully — from a task-completion perspective, the project was healthy. The problem was at the meta-level: nobody compared what was being built against what the milestone was supposed to achieve.

The "UI Consistency" milestone was intended to standardize visual patterns across the application. Over the course of phases 7 through 15, it absorbed feature work (security dashboard, GitHub viewer tabs) that had nothing to do with UI consistency. Each individual phase may have been justified in context, but the cumulative effect was a milestone whose name bore no relationship to its contents. This makes it harder to reason about project history, estimate future milestones, and understand what was actually shipped in each version.

The lesson generalizes: milestone auditing should be a periodic activity, not just a closing ceremony. By the time a milestone is "ready to close," scope creep has already happened. Running audits mid-milestone — comparing completed phases against the original intent — catches drift early enough to either re-scope the milestone or split off unrelated work into a new one. The cost of an audit is low (reading the original goals and comparing against actual deliverables); the cost of undetected scope creep is confusion, unreliable velocity metrics, and difficulty prioritizing future work.

## Related Concepts

- [[concepts/pixi-js-commit-graph-rendering]] - The v1.2 milestone planning that surfaced v1.1's scope creep
- [[concepts/windows-shell-parsing-cli-wrappers]] - Another process friction discovered in the same planning session

## Sources

- [[daily/2026-04-18.md]] - Discovered v1.1 "UI Consistency" milestone massively exceeded scope during v1.2 initialization; phases 7–15 shipped features unrelated to UI consistency
