---
title: "Vitest Parallel File Execution Deadlocks libSQL Writes"
aliases: [vitest-parallelism-libsql, libsql-write-deadlock, file-parallelism-false]
tags: [vitest, libsql, testing, sqlite, concurrency]
sources:
  - "daily/2026-04-21.md"
created: 2026-04-21
updated: 2026-04-21
---

# Vitest Parallel File Execution Deadlocks libSQL Writes

When Vitest runs test files in parallel (the default behavior), tests that perform write operations against a libSQL database deadlock. libSQL's write serialization cannot handle concurrent write transactions from multiple Vitest worker threads hitting the same database. The fix is to set `fileParallelism: false` in `vitest.config.ts`, forcing sequential file execution while still allowing parallel tests within a single file.

## Key Points

- Vitest's default `fileParallelism: true` runs test files in separate worker threads concurrently
- libSQL serializes write transactions; concurrent writers from multiple Vitest workers cause deadlocks rather than queuing
- Setting `fileParallelism: false` in `vitest.config.ts` resolves the deadlock by running files sequentially
- Tests within a single file can still run concurrently since they share a single worker thread and connection
- This affects any test suite that writes to a shared libSQL/SQLite database — read-only tests are unaffected

## Details

Vitest achieves test parallelism by running each test file in its own worker thread. When multiple workers simultaneously attempt write transactions against the same libSQL database, the database's write-ahead log (WAL) mode allows concurrent reads but serializes writes. In standard SQLite, concurrent write attempts result in `SQLITE_BUSY` errors that can be retried with a timeout. However, the libSQL client library's connection handling and Vitest's worker lifecycle interact poorly — instead of clean busy errors, the operations deadlock, with workers waiting indefinitely for locks that will never be released.

The root cause is that each Vitest worker maintains its own database connection, and libSQL's write lock acquisition doesn't gracefully handle the pattern of many short-lived concurrent writers. The pragmatic fix — disabling file-level parallelism — trades some test execution speed for reliability. For RepoVault's Phase 16 test suite (100 tests across multiple files), the sequential execution overhead was acceptable. The alternative of giving each test file its own database instance would require significant test infrastructure changes and was not pursued.

This limitation should be considered when designing test suites for libSQL-backed applications. Integration tests that write to the database should either run sequentially (via `fileParallelism: false`) or use per-file database isolation. Unit tests that mock the database layer are unaffected and can run in parallel.

## Related Concepts

- [[concepts/libsql-prisma-createmany-limitation]] - Another libSQL operational constraint discovered in the same phase
- [[concepts/github-api-rest-graphql-hybrid-sync]] - The sync feature whose tests triggered the deadlock due to heavy write operations

## Sources

- [[daily/2026-04-21.md]] - Discovered during Phase 16 testing; vitest parallel file execution deadlocked libSQL writes, resolved by setting `fileParallelism: false` in vitest.config.ts
