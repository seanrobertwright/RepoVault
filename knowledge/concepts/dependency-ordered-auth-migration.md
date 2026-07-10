---
title: "Dependency-Ordered Auth Migration Pattern"
aliases: [auth-migration-ordering, helper-first-callback-last, token-off-session-migration]
tags: [authentication, migration, refactoring, dependency-ordering, security]
sources:
  - "daily/2026-07-07.md"
created: 2026-07-07
updated: 2026-07-07
---

# Dependency-Ordered Auth Migration Pattern

When migrating an authentication system from session-based token access (`session.accessToken`) to a centralized helper pattern (`requireAuthWithToken()`), the migration must follow a strict dependency order: (1) create the new helper/wrapper first, (2) migrate all consumers to use it, (3) remove the old session-callback mechanism last. This ordering ensures that authentication never breaks at any intermediate commit — every commit in the migration sequence has a valid, working auth path.

## Key Points

- The helper/wrapper (e.g., `requireAuthWithToken()`) must be created and tested before any consumer is migrated, because consumers depend on it
- Consumer migration can be parallelized or batched (e.g., split by directory), but all consumers must be migrated before the old mechanism is removed
- The old mechanism (e.g., session callback that attaches `accessToken` to the session object) is removed in the final task, only after all consumers have been verified migrated
- `grep -rl "session.accessToken"` serves as a migration-completeness gate — the negative assertion must pass before the callback can be safely removed
- This ordering applies to any multi-file auth refactor where a new abstraction replaces direct access to auth state

## Details

In RepoVault's Phase 20 (HARD-08 requirement), the auth system used a Next-Auth session callback that attached the GitHub `accessToken` directly to the session object. Over 23 route handlers and 5 viewer pages accessed `session.accessToken` directly. The migration plan replaced this with a `requireAuthWithToken()` helper that encapsulates token retrieval, validation, and error handling.

The dependency ordering was explicit in the plan structure. Task 1 created the `requireAuthWithToken` helper in the auth module and added tests. Tasks 2a and 2b (split by directory boundary) migrated 23 reader routes to use the new helper instead of `session.accessToken`. Task 3 migrated 5 viewer pages and, as its final step, removed the session callback that attached `accessToken` to the session — but only after a `grep` verification confirmed zero remaining direct accesses.

This ordering prevents a class of intermediate-state failures common in large auth refactors. If the callback were removed before all consumers were migrated, the remaining consumers would receive sessions without `accessToken`, causing silent auth failures (routes returning 401 or null data rather than crashing visibly). By keeping the callback alive until the last consumer is migrated, every intermediate commit maintains backward compatibility. Research flagged three specific traps: the ~30-file scope of the migration (not a one-liner), collections routes' try/catch swallowing `requireAuth()` errors (requiring inline `auth()` null-checks), and CSP needing `script-src 'unsafe-inline'` for the inline theme script.

## Related Concepts

- [[concepts/directory-boundary-migration-splitting]] - The splitting technique used to decompose the consumer migration phase (Tasks 2a/2b)
- [[concepts/plan-file-scope-thresholds]] - The thresholds that required the 22-file consumer migration to be split

## Sources

- [[daily/2026-07-07.md]] - Phase 20 HARD-08 token-off-session migration: helper created first (Task 1), 23 readers migrated (Tasks 2a/2b), session callback removed last (Task 3); research surfaced three executor traps before planning
