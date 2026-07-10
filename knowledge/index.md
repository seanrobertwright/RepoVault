# Knowledge Base Index

| Article | Summary | Compiled From | Updated |
|---------|---------|---------------|---------|
| [[concepts/dnd-kit-pointer-capture]] | dnd-kit captures pointer events during drag, breaking native mouse enter/leave on other elements | daily/2026-04-09.md | 2026-04-09 |
| [[concepts/dnd-kit-nested-droppable-contexts]] | useDroppable registers in nearest DndContext — nested contexts create isolated droppable registries | daily/2026-04-09.md | 2026-04-09 |
| [[concepts/dom-hit-testing-drag-drop]] | document.elementsFromPoint() as escape hatch for drag-and-drop when dnd-kit droppables can't register cross-context | daily/2026-04-09.md | 2026-04-09 |
| [[concepts/authjs-github-oauth-issuer]] | GitHub sends iss=https://github.com/login/oauth in OAuth callbacks; @auth/core defaults to "https://authjs.dev" causing mismatch | daily/2026-04-09.md | 2026-04-09 |
| [[connections/dnd-kit-pointer-and-context-isolation]] | Pointer capture + nested context isolation combine to require DOM hit-testing as the only viable drag-drop solution | daily/2026-04-09.md | 2026-04-09 |
| [[concepts/nextjs-16-middleware-deprecation]] | Next.js 16 deprecated middleware.ts convention; auth redirects must move to server components | daily/2026-04-12.md | 2026-04-12 |
| [[concepts/docker-oauth-callback-networking]] | CLI OAuth callback servers bind to localhost inside Docker containers, unreachable from host browser without port mapping | daily/2026-04-12.md | 2026-04-12 |
| [[concepts/python-subprocess-gc-lifecycle]] | Python GC can kill subprocess.Popen objects out of scope, terminating OAuth callback servers mid-flow | daily/2026-04-12.md | 2026-04-12 |
| [[concepts/cli-ephemeral-port-oauth]] | CLIs use OS-assigned ephemeral ports for OAuth callbacks with no config option, complicating Docker port mapping | daily/2026-04-12.md | 2026-04-12 |
| [[connections/docker-oauth-compound-failures]] | Docker networking + subprocess GC + ephemeral ports create multi-layered OAuth failure requiring all three fixes | daily/2026-04-12.md | 2026-04-12 |
| [[concepts/github-api-rest-graphql-hybrid-sync]] | REST bulk sync for initial commit load + GraphQL enrichment for PR associations; hybrid strategy outperforms either alone | daily/2026-04-18.md | 2026-04-18 |
| [[concepts/pixi-js-commit-graph-rendering]] | Pixi.js WebGL-accelerated rendering for git commit DAG visualization with viewport virtualization | daily/2026-04-18.md | 2026-04-18 |
| [[concepts/force-push-reconciliation-git-graphs]] | Detecting and displaying unreachable commits after force-pushes in commit graph visualization | daily/2026-04-18.md | 2026-04-18 |
| [[concepts/milestone-scope-creep-without-auditing]] | Unaudited milestones silently accumulate scope creep; v1.1 shipped far beyond "UI Consistency" goal unnoticed | daily/2026-04-18.md | 2026-04-18 |
| [[concepts/windows-shell-parsing-cli-wrappers]] | Node.js CLI wrappers that interpolate strings into shell commands fail on Windows due to different escaping rules | daily/2026-04-18.md, daily/2026-07-07.md | 2026-07-07 |
| [[connections/commit-graph-sync-layout-reconciliation]] | Sync strategy, layout engine, and force-push reconciliation form a coupled pipeline where design decisions must be mutually consistent | daily/2026-04-18.md | 2026-04-18 |
| [[concepts/libsql-prisma-createmany-limitation]] | libSQL Prisma adapter rejects createMany({skipDuplicates:true}); requires raw INSERT OR IGNORE via $executeRawUnsafe | daily/2026-04-21.md | 2026-04-21 |
| [[concepts/vitest-libsql-write-deadlock]] | Vitest parallel file execution deadlocks libSQL writes; requires fileParallelism: false in vitest config | daily/2026-04-21.md | 2026-04-21 |
| [[concepts/llm-commit-classification-pipeline]] | Batched LLM commit classification using Haiku at temp 0, 20-commit batches, 4 concurrent workers, strict Pydantic validation | daily/2026-04-21.md | 2026-04-21 |
| [[concepts/merge-commit-llm-bypass]] | All merge commits bypass LLM classification, inheriting first-parent type or defaulting to chore | daily/2026-04-21.md | 2026-04-21 |
| [[concepts/rolling-cost-cap-ai-features]] | Per-user rolling 24h cost cap (aiDailyCapCents) with always-visible spend indicator for AI features | daily/2026-04-21.md | 2026-04-21 |
| [[connections/libsql-operational-constraints]] | libSQL's createMany gap + write deadlocks under parallel testing both stem from SQLite-compatibility divergence | daily/2026-04-21.md | 2026-04-21 |
| [[concepts/agent-session-limit-recovery]] | Recovering orphaned uncommitted work after agents die at session limits; requires plan-aware verification against acceptance criteria | daily/2026-07-07.md | 2026-07-07 |
| [[concepts/plan-file-scope-thresholds]] | Scope-sanity thresholds for task/plan sizing: >10 files/task warning, >15 files/plan blocker; mechanical transforms not exempt | daily/2026-07-07.md | 2026-07-07 |
| [[concepts/directory-boundary-migration-splitting]] | Splitting over-scoped mechanical migrations along directory boundaries with per-half negative-grep verification | daily/2026-07-07.md | 2026-07-07 |
| [[concepts/dependency-ordered-auth-migration]] | Helper-first, callback-last ordering for auth system migrations ensures auth never breaks at intermediate commits | daily/2026-07-07.md | 2026-07-07 |
| [[concepts/stale-orchestrator-state-after-agent-death]] | Orchestrator wrappers report last-known state after agent kills; cross-reference TaskList + working tree for ground truth | daily/2026-07-07.md | 2026-07-07 |
| [[connections/agent-recovery-stale-state-verification]] | Agent kills create orphaned work + stale notifications; correct recovery requires addressing both sequentially with plan-aware verification | daily/2026-07-07.md | 2026-07-07 |
