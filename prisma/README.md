# The Prisma schema is frozen

`schema.prisma` and the migrations in `migrations` are frozen from 1.1.0, the last Node release. Don't change the schema and don't add a migration.

Why: 2.0.0 replaces the Node server with the Rust one in `crates`. The Rust server adopts an existing database in place only if its tables match the schema these migrations make, which `crates/core/migrations/0001_prisma_schema.sql` repeats. It refuses any other database without changing it. A change here would give people's databases a schema that 2.0.0 refuses.

`scripts/release/__tests__/last-node-release.test.ts` fails when any of these files changes.

New tables and columns belong in a new migration in `crates/core/migrations`, which the Rust server runs at startup.
