import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";
import "dotenv/config";

const url = process.env.DATABASE_URL || "file:./dev.db";
const client = createClient({ url });

const sql = readFileSync(
  "prisma/migrations/20260421_classifier_status/migration.sql",
  "utf8"
);
// Strip comment-only lines, then split on ';'
const statements = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter((s) => s.length > 0);

for (const stmt of statements) {
  try {
    console.log("Executing:", stmt.slice(0, 80).replace(/\n/g, " "));
    await client.execute(stmt);
    console.log("  OK");
  } catch (e) {
    const msg = String(e.message || e);
    if (
      msg.includes("duplicate column") ||
      msg.includes("already exists")
    ) {
      console.log("  SKIPPED (already applied):", msg);
    } else {
      console.error("  FAILED:", msg);
      throw e;
    }
  }
}

const migName = "20260421_classifier_status";
try {
  const existing = await client.execute({
    sql: "SELECT id FROM _prisma_migrations WHERE migration_name = ?",
    args: [migName],
  });
  if (existing.rows.length === 0) {
    await client.execute({
      sql: `INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?)`,
      args: [
        crypto.randomUUID(),
        "manual-apply-" + Date.now(),
        migName,
        statements.length,
      ],
    });
    console.log("Recorded migration in _prisma_migrations");
  } else {
    console.log("Migration already recorded");
  }
} catch (e) {
  console.error("Failed to record migration:", e.message);
}

await client.close();
console.log("Done");
