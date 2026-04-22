---
title: "libSQL Adapter Rejects Prisma createMany skipDuplicates"
aliases: [libsql-createmany, prisma-skip-duplicates-libsql, insert-or-ignore-libsql]
tags: [libsql, prisma, sqlite, orm, database]
sources:
  - "daily/2026-04-21.md"
created: 2026-04-21
updated: 2026-04-21
---

# libSQL Adapter Rejects Prisma createMany skipDuplicates

The libSQL Prisma adapter does not support the `createMany({ skipDuplicates: true })` operation that works with standard SQLite and other Prisma adapters. The workaround is to use raw SQL via `$executeRawUnsafe` with SQLite's native `INSERT OR IGNORE` syntax, which provides the same idempotent upsert behavior at the database level.

## Key Points

- `prisma.model.createMany({ skipDuplicates: true })` throws an error when using the libSQL adapter, despite being valid Prisma API
- The fix is to drop down to raw SQL: `$executeRawUnsafe('INSERT OR IGNORE INTO ...')` provides equivalent semantics
- This was encountered during Phase 16-02 (REST sync primitives) and logged as a plan deviation
- `INSERT OR IGNORE` silently skips rows that would violate unique constraints, matching `skipDuplicates` behavior exactly
- This limitation is specific to the libSQL adapter — standard Prisma SQLite driver supports `skipDuplicates`

## Details

Prisma's `createMany` with `skipDuplicates: true` is a convenience API that translates to database-specific "insert if not exists" semantics. For PostgreSQL, it generates `ON CONFLICT DO NOTHING`; for SQLite, it should generate `INSERT OR IGNORE`. However, the libSQL adapter (used for Turso and libSQL-based deployments) does not implement this translation, causing the operation to fail at runtime.

The practical impact is that any bulk insert operation that needs idempotency — such as syncing commits from GitHub where the same commit SHA may be encountered multiple times — cannot use Prisma's type-safe `createMany` API. Instead, the developer must construct raw SQL strings with `$executeRawUnsafe`, losing Prisma's type checking, parameter binding safety, and model-level validation. The `$executeRawUnsafe` variant (as opposed to `$executeRaw`) is often necessary because the table and column names may be dynamic or the query structure doesn't fit Prisma's tagged template literal syntax.

This is a known gap in the libSQL adapter ecosystem. Applications that rely heavily on bulk upsert patterns should evaluate whether the libSQL adapter's limitations are acceptable before committing to it, or plan for raw SQL escape hatches in their data access layer. The workaround is stable and performant — `INSERT OR IGNORE` is a well-supported SQLite primitive — but it bypasses Prisma's abstraction layer and requires manual SQL maintenance.

## Related Concepts

- [[concepts/vitest-libsql-write-deadlock]] - Another libSQL operational constraint discovered in the same phase
- [[concepts/github-api-rest-graphql-hybrid-sync]] - The sync layer that requires bulk idempotent inserts, triggering this limitation

## Sources

- [[daily/2026-04-21.md]] - Encountered during Phase 16-02 (REST sync primitives) as a deviation; had to replace `createMany({skipDuplicates:true})` with raw `INSERT OR IGNORE` via `$executeRawUnsafe`
