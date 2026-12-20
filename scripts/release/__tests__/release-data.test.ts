// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/release-data.mjs");
const MIGRATIONS = resolve("crates/core/migrations");
const migrations = readdirSync(MIGRATIONS)
  .filter((name) => /^\d+_.+\.sql$/.test(name))
  .sort();

const folders: string[] = [];
afterAll(() => {
  for (const folder of folders.splice(0)) {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      // On Windows the database driver can hold a file a little after it is closed. The
      // folder is in the system's temporary folder, which is cleaned anyway, so this tries
      // once: retrying cost seconds a test.
    }
  }
});

/**
 * Runs SQL on a database file in one transaction, and closes it. Outside a transaction
 * SQLite writes each statement to disk on its own, which made each test take many seconds
 * on CI's runners.
 */
async function execute(file: string, sql: string) {
  const database = createClient({ url: pathToFileURL(file).href });
  try {
    await database.executeMultiple(`BEGIN;\n${sql};\nCOMMIT;`);
  } finally {
    database.close();
  }
}

/** A database as the app leaves it after running the first `count` migrations, as sqlx records them. */
async function appDatabase(count = migrations.length) {
  const folder = mkdtempSync(join(tmpdir(), "repovault-release-data-"));
  folders.push(folder);
  const file = join(folder, "dev.db");
  const applied = migrations.slice(0, count);
  await execute(
    file,
    [
      `CREATE TABLE _sqlx_migrations (version BIGINT PRIMARY KEY, description TEXT NOT NULL,
         installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, success BOOLEAN NOT NULL,
         checksum BLOB NOT NULL, execution_time BIGINT NOT NULL);`,
      ...applied.map((name) => readFileSync(join(MIGRATIONS, name), "utf8")),
      ...applied.map(
        (name) =>
          `INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
           VALUES (${Number(name.split("_")[0])}, '${name}', 1, x'00', 1);`,
      ),
    ].join("\n"),
  );
  return file;
}

const run = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

describe("the release tests' data", () => {
  it("is found again, with every migration applied", async () => {
    const database = await appDatabase();
    expect(run("seed", database).status).toBe(0);
    const checked = run("check", database);
    expect(checked.stderr).toBe("");
    expect(checked.status).toBe(0);
  });

  it("is found again after the update migrated the database it was made in", async () => {
    const database = await appDatabase(migrations.length - 1);
    expect(run("seed", database).status).toBe(0);
    const last = migrations.at(-1)!;
    await execute(
      database,
      `${readFileSync(join(MIGRATIONS, last), "utf8")}
       INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
       VALUES (${Number(last.split("_")[0])}, 'last', 1, x'00', 1);`,
    );
    expect(run("check", database).status).toBe(0);
  });

  it.each<[string, string, RegExp]>([
    ["the user is gone", `DELETE FROM "User" WHERE id = 'release-check'`, /user release-check is gone/],
    ["the user's name changed", `UPDATE "User" SET name = 'Release check - ?' WHERE id = 'release-check'`, /named/],
    ["the setting is gone", "DELETE FROM instance_setting", /setting searxng_url is gone/],
    ["the last migration isn't applied", "DELETE FROM _sqlx_migrations WHERE version = (SELECT max(version) FROM _sqlx_migrations)", /aren't applied/],
    ["a migration failed", "UPDATE _sqlx_migrations SET success = 0 WHERE version = 1", /failed: 1\b/],
    [
      "a newer version migrated it",
      "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) VALUES (9999, 'newer', 1, x'00', 1)",
      /doesn't know: 9999/,
    ],
  ])("fails when %s", async (_name, change, reason) => {
    const database = await appDatabase();
    expect(run("seed", database).status).toBe(0);
    await execute(database, change);
    const checked = run("check", database);
    expect(checked.status).toBe(1);
    expect(checked.stderr).toMatch(reason);
  });

  it("fails when it was never made", async () => {
    const checked = run("check", await appDatabase());
    expect(checked.status).toBe(1);
    expect(checked.stderr).toMatch(/gone/);
  });

  it("fails on a file that isn't the app's database", async () => {
    const folder = mkdtempSync(join(tmpdir(), "repovault-release-data-"));
    folders.push(folder);
    const checked = run("check", join(folder, "empty.db"));
    expect(checked.status).toBe(1);
  });
});
