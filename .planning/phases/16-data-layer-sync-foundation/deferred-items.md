# Deferred Items — Phase 16

Items discovered during plan execution that are out of scope for the current plan.

## From Plan 16-03

- **TS errors in src/lib/graph/sync/persist.ts (lines 65, 69):** `Type 'true' is not assignable to type 'never'`. File belongs to Plan 16-02 (concurrent wave 2 plan); not yet committed. Plan 16-02 owns the fix.
- **Pre-existing TS error in src/lib/security/__tests__/orchestrator.test.ts:** filter-predicate type mismatch. Called out in Plan 16-01 SUMMARY as out of scope.
