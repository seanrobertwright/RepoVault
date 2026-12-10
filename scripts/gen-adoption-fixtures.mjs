#!/usr/bin/env node
// Writes the databases that crates/core/tests/adoption.rs adopts: one made by
// `prisma migrate deploy` and one by `prisma db push`. Each is saved as the SQL that
// SQLite stored, so the Rust tests don't need Node.
//
// Usage (after npm ci): node scripts/gen-adoption-fixtures.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createClient } from "@libsql/client";

const ROOT = resolve(import.meta.dirname, "..");
const FIXTURES = join(ROOT, "crates/core/tests/fixtures");

const literal = (value) => {
  if (value === null) return "NULL";
  return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
};

/** The statements that make the same tables, indexes and migration history. */
async function dump(database) {
  const db = createClient({ url: `file:${database}` });
  try {
    const { rows: objects } = await db.execute(
      "SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
    );
    const statements = objects.map(({ sql }) => `${sql};`);
    if (objects.some(({ name }) => name === "_prisma_migrations")) {
      const { rows, columns } = await db.execute("SELECT * FROM _prisma_migrations");
      for (const row of rows) {
        const values = columns.map((column) => literal(row[column]));
        statements.push(`INSERT INTO "_prisma_migrations" VALUES (${values.join(", ")});`);
      }
    }
    return `${statements.join("\n\n").replaceAll("\r\n", "\n")}\n`;
  } finally {
    db.close();
  }
}

mkdirSync(FIXTURES, { recursive: true });
const folder = mkdtempSync(join(tmpdir(), "repovault-fixtures-"));
try {
  for (const [name, command] of [
    ["migrate-deploy", ["migrate", "deploy"]],
    ["db-push", ["db", "push"]],
  ]) {
    const database = join(folder, `${name}.db`);
    execFileSync(process.execPath, [join(ROOT, "node_modules/prisma/build/index.js"), ...command], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: `file:${database}`, CHECKPOINT_DISABLE: "1" },
      stdio: "inherit",
    });
    writeFileSync(
      join(FIXTURES, `${name}.sql`),
      `-- Made by scripts/gen-adoption-fixtures.mjs from \`prisma ${command.join(" ")}\`.\n\n${await dump(database)}`,
    );
  }
} finally {
  try {
    rmSync(folder, { recursive: true, force: true });
  } catch {
    // On Windows the database client can keep the file locked until this process ends.
  }
}
