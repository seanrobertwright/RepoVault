#!/usr/bin/env node
// The data that the release tests make with the previous version and look for after the
// update, on the desktop (scripts/installer/check.ps1) and in Docker (docker/release.test.ts).
//
// - `seed <database>` adds a user and an instance setting. Run it while the app is closed.
// - `check <database> [migrations]` fails, and says why, unless both are there as they were
//   added and the database has every migration in `migrations` applied, and no other.
//   `migrations` is crates/core/migrations unless given.
//
// Usage: node scripts/release/release-data.mjs seed|check <database> [migrations]
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";

/** What `seed` adds, with text that a wrong encoding would change. */
const USER = { id: "release-check", name: "Release check – ✓" };
const SETTING = { name: "searxng_url", value: "http://release-check.invalid:8080" };

const MIGRATIONS = resolve(import.meta.dirname, "../../crates/core/migrations");

/** The versions of the migrations in `folder`, from their file names, in order. */
function versions(folder) {
  return readdirSync(folder)
    .map((name) => /^(\d+)_.+\.sql$/.exec(name)?.[1])
    .filter((version) => version !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
}

async function seed(database) {
  await database.batch(
    [
      { sql: 'INSERT INTO "User" (id, name) VALUES (?, ?)', args: [USER.id, USER.name] },
      { sql: "INSERT INTO instance_setting (name, value) VALUES (?, ?)", args: [SETTING.name, SETTING.value] },
    ],
    "write",
  );
}

/** What is wrong with the database, if anything. */
async function check(database, folder) {
  const problems = [];
  const users = (await database.execute({ sql: 'SELECT name FROM "User" WHERE id = ?', args: [USER.id] })).rows;
  if (users.length !== 1 || users[0].name !== USER.name) {
    problems.push(`The user ${USER.id} is ${users.length ? `named ${JSON.stringify(users[0].name)}` : "gone"}.`);
  }
  const settings = (
    await database.execute({ sql: "SELECT value FROM instance_setting WHERE name = ?", args: [SETTING.name] })
  ).rows;
  if (settings.length !== 1 || settings[0].value !== SETTING.value) {
    problems.push(`The setting ${SETTING.name} is ${settings.length ? JSON.stringify(settings[0].value) : "gone"}.`);
  }

  const expected = versions(folder);
  const applied = (await database.execute("SELECT version, success FROM _sqlx_migrations ORDER BY version")).rows;
  const done = applied.filter((row) => Number(row.success) === 1).map((row) => Number(row.version));
  const missing = expected.filter((version) => !done.includes(version));
  const unknown = applied.map((row) => Number(row.version)).filter((version) => !expected.includes(version));
  const failed = applied.filter((row) => Number(row.success) !== 1).map((row) => Number(row.version));
  if (missing.length) problems.push(`These migrations aren't applied: ${missing.join(", ")}.`);
  if (failed.length) problems.push(`These migrations failed: ${failed.join(", ")}.`);
  if (unknown.length) problems.push(`The database has migrations this version doesn't know: ${unknown.join(", ")}.`);
  return problems;
}

const [command, file, folder = MIGRATIONS] = process.argv.slice(2);
if (!["seed", "check"].includes(command) || !file) {
  console.error("Usage: node scripts/release/release-data.mjs seed|check <database> [migrations]");
  process.exit(2);
}

const database = createClient({ url: pathToFileURL(resolve(file)).href });
try {
  if (command === "seed") {
    await seed(database);
  } else {
    const problems = await check(database, folder);
    if (problems.length) {
      console.error(`The data isn't as the release tests left it:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(`${file}: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  database.close();
}
