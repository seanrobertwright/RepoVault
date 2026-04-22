---
title: "Connection: libSQL Operational Constraints in ORM and Testing"
connects:
  - "concepts/libsql-prisma-createmany-limitation"
  - "concepts/vitest-libsql-write-deadlock"
sources:
  - "daily/2026-04-21.md"
created: 2026-04-21
updated: 2026-04-21
---

# Connection: libSQL Operational Constraints in ORM and Testing

## The Connection

Two independent libSQL limitations — the Prisma adapter's missing `createMany({skipDuplicates})` support and write deadlocks under Vitest parallel execution — both stem from libSQL's position as a SQLite-compatible database that doesn't fully implement the operational patterns that tooling expects from SQLite. Both constraints surfaced during the same phase (Phase 16, data layer sync) and both required workarounds that deviate from standard patterns.

## Key Insight

These constraints share a root cause: libSQL is wire-compatible with SQLite at the query level but diverges in operational characteristics. The Prisma adapter doesn't translate `skipDuplicates` because libSQL's driver layer handles query generation differently than the standard SQLite driver. The Vitest deadlock occurs because libSQL's connection multiplexing handles concurrent write locks differently than raw SQLite's WAL mode. In both cases, the developer's mental model of "libSQL ≈ SQLite" leads to choosing standard patterns that fail, requiring escape hatches (raw SQL, sequential execution) that would be unnecessary with standard SQLite.

The practical implication is that adopting libSQL (for Turso or embedded use) requires auditing both the ORM layer and the test infrastructure for SQLite-isms that libSQL doesn't support. These constraints are not documented prominently and surface only at runtime during integration testing or production-like workloads.

## Evidence

During RepoVault's Phase 16 (data layer sync foundation), both constraints appeared within the same development cycle:
1. Bulk commit sync needed idempotent inserts — `createMany({skipDuplicates})` was the natural Prisma API but failed with the libSQL adapter, requiring a fallback to `$executeRawUnsafe('INSERT OR IGNORE ...')`
2. The 100-test integration suite deadlocked under Vitest's default parallel execution, requiring `fileParallelism: false` in `vitest.config.ts`

Neither issue appeared during unit testing or with small data volumes. Both required production-scale data patterns (bulk inserts, concurrent test suites) to manifest.

## Related Concepts

- [[concepts/libsql-prisma-createmany-limitation]]
- [[concepts/vitest-libsql-write-deadlock]]
- [[concepts/github-api-rest-graphql-hybrid-sync]] - The sync feature that exercises both constraints through bulk writes and comprehensive testing
