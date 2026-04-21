# Deferred Items — Phase 17

Items discovered during execution that are out of scope for the current plan.

## From Plan 17-03 execution (2026-04-21)

### Pre-existing TypeScript errors (NOT caused by 17-03)

**1. `src/lib/graph/classifier/__tests__/*.test.ts` — module not found errors**
- Files: batch.test.ts, cap.test.ts, deterministic.test.ts, watchdog.test.ts
- Issue: Tests reference `@/lib/graph/classifier/*` modules which are being implemented by Plan 17-02 (Wave 2 parallel). These tests appear to have been committed without the corresponding source modules, or 17-02 landed partial RED tests.
- Scope: Belongs to Plan 17-02. Will resolve when 17-02's GREEN phase implements `batch.ts`, `cap.ts`, `deterministic.ts`, `watchdog.ts`.
- Action for 17-03: None — our plan is file-disjoint from 17-02 per plan frontmatter.

**2. `src/lib/security/__tests__/orchestrator.test.ts(137)` — TS2769 filter predicate type mismatch**
- Issue: Filter predicate on `unknown[]` expects a type-guard; existing code uses a regular boolean predicate.
- Pre-existing from an earlier phase (not caused by 17-03).
- Action for 17-03: None.
