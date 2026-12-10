// Prepares the database before the app starts in Docker. docker-entrypoint.sh runs it.
//
// Usage:
//   node database.mjs back-up             before every start
//   node database.mjs migrate             before every start, after back-up
//   node database.mjs prisma <arguments>  by hand, for example `prisma db push`
//   node database.mjs record-migrations   by hand, after `prisma db push`
//
// back-up and migrate are separate processes because the database client can keep the
// file locked after it is closed, and then Prisma cannot open it.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createClient } from "@libsql/client";

// The Prisma CLI, its config and the migrations are installed next to this file.
const HERE = import.meta.dirname;

/** A problem the person running the container has to solve. Printed without a stack trace. */
class Stop extends Error {}

const NO_HISTORY = `The database has no record of its first migration, so it was probably made with "prisma db push".
It was not changed. Do this once:

  1. Stop the app and back it up:
       docker compose stop app
       docker compose cp app:/app/data ./repovault-data-backup
  2. Bring its tables up to date:
       docker compose run --rm --no-deps app prisma db push
     Do not add --accept-data-loss. If Prisma warns about data loss, answer no and stop here.
  3. Record the migrations as applied:
       docker compose run --rm --no-deps app record-migrations

Then start the app again:
       docker compose up -d`;

/** The database file that DATABASE_URL names. */
function databasePath() {
  const [, path] = /^file:([^?]+)/.exec(process.env.DATABASE_URL ?? "") ?? [];
  if (!path) throw new Stop("DATABASE_URL must be a file, for example file:/app/data/dev.db.");
  return resolve(path);
}

function prisma(database, args, stdio = "inherit") {
  return spawnSync(
    process.execPath,
    [join(HERE, "node_modules/prisma/build/index.js"), ...args],
    {
      cwd: HERE,
      env: {
        ...process.env,
        DATABASE_URL: `file:${database}`,
        CHECKPOINT_DISABLE: "1",
        PRISMA_HIDE_UPDATE_MESSAGE: "1",
      },
      stdio,
      encoding: "utf8",
    },
  );
}

/** The names of the migrations this version has, oldest first. */
const migrationNames = () =>
  readdirSync(join(HERE, "prisma/migrations"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

const backupFolder = (database) => join(dirname(database), "backups");

/** Tells the reader which backup to go back to. */
function whereBackupsAre(database) {
  const folder = backupFolder(database);
  const newest = existsSync(folder)
    ? readdirSync(folder).filter((name) => name.endsWith(".db")).sort().at(-1)
    : undefined;
  return newest
    ? `The newest backup is ${join(folder, newest)}.\nTo go back to it, see "Upgrading" in the README.`
    : "There is no backup, because there was no database before.";
}

const BEFORE_UPGRADE = "-before-upgrade.db";

/**
 * Copies the database, including changes that are still in its -wal file. Copies made
 * before an upgrade are kept. Of the others, only the newest is, so that restarts do
 * not fill the disk.
 */
async function copyDatabase(db, database, upgrading) {
  // Only the owner may read a backup, from its first byte. It holds the same GitHub
  // tokens as the database.
  process.umask(0o077);
  const folder = backupFolder(database);
  mkdirSync(folder, { recursive: true });
  const name = new Date().toISOString().replace(/[:.]/g, "-") + (upgrading ? BEFORE_UPGRADE : ".db");
  const backup = join(folder, name);
  const unfinished = `${backup}.partial`;
  try {
    await db.execute({ sql: "VACUUM INTO ?", args: [unfinished] });
    renameSync(unfinished, backup);
  } catch (error) {
    rmSync(unfinished, { force: true });
    throw new Stop(`The database could not be backed up, so it was not changed: ${error.message}`);
  }
  console.log(`Backed up the database to ${backup}`);
  if (upgrading) return;
  for (const other of readdirSync(folder)) {
    if (other !== name && other.endsWith(".db") && !other.endsWith(BEFORE_UPGRADE)) {
      rmSync(join(folder, other));
    }
  }
}

async function tableNames(db) {
  const { rows } = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
  return rows.map((row) => row.name).filter((name) => !name.startsWith("sqlite_"));
}

/** The rows in Prisma's record of the migrations that ran on this database. */
async function migrationHistory(db) {
  const { rows } = await db.execute(
    "SELECT migration_name AS name, finished_at, rolled_back_at FROM _prisma_migrations",
  );
  return rows;
}

/** Backs up an existing database, or refuses it without changing it. */
async function backUp(database) {
  if (!existsSync(database)) return;
  const db = createClient({ url: `file:${database}` });
  try {
    const tables = await tableNames(db);
    const history = tables.includes("_prisma_migrations") ? await migrationHistory(db) : [];
    const applied = new Set(
      history.filter((row) => row.rolled_back_at === null).map((row) => row.name),
    );
    const migrations = migrationNames();
    // Looking for any history is not enough: a `prisma migrate` command run on a database
    // made with `prisma db push` can record a later migration without the first one.
    if (!applied.has(migrations[0]) && tables.some((name) => name !== "_prisma_migrations")) {
      throw new Stop(NO_HISTORY);
    }
    const failed = history.find((row) => row.finished_at === null && row.rolled_back_at === null);
    if (failed) {
      throw new Stop(
        `The migration ${failed.name} did not finish on an earlier start.\n${whereBackupsAre(database)}`,
      );
    }
    await copyDatabase(db, database, migrations.some((name) => !applied.has(name)));
  } finally {
    db.close();
  }
}

/** Creates a missing database, or brings an existing one up to date. */
function migrate(database) {
  mkdirSync(dirname(database), { recursive: true });
  if (prisma(database, ["migrate", "deploy"]).status !== 0) {
    throw new Stop(`The migration failed. The error is above.\n${whereBackupsAre(database)}`);
  }
}

/** Runs the Prisma CLI on the database. */
function runPrisma(database, args) {
  process.exitCode = prisma(database, args).status ?? 1;
}

/**
 * Gives a database made with `prisma db push` the history that `prisma migrate deploy`
 * would have written. Running it again is safe.
 */
function recordMigrations(database) {
  const schemas = ["--from-config-datasource", "--to-schema", "prisma/schema.prisma"];
  if (prisma(database, ["migrate", "diff", ...schemas, "--exit-code"]).status !== 0) {
    throw new Stop(
      'The database does not match this version, so nothing was recorded.\nRun "prisma db push" first.',
    );
  }
  for (const name of migrationNames()) {
    const { status, stdout, stderr } = prisma(
      database,
      ["migrate", "resolve", "--applied", name],
      "pipe",
    );
    // P3008: it is already recorded as applied.
    if (status !== 0 && !stderr.includes("P3008")) {
      throw new Stop(`Could not record ${name}:\n${stdout}${stderr}`);
    }
  }
  console.log("Recorded the migrations. Start the app again.");
}

const commands = {
  "back-up": backUp,
  migrate,
  prisma: runPrisma,
  "record-migrations": recordMigrations,
};

/** The commands that run on every start. If one fails, the app does not start. */
const START_COMMANDS = ["back-up", "migrate"];

const [name = "", ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(commands, name)) throw new Stop(`Unknown command: ${name}`);
  await commands[name](databasePath(), args);
} catch (error) {
  if (START_COMMANDS.includes(name)) console.error("\nRepoVault did not start.\n");
  console.error(error instanceof Stop ? error.message : error);
  process.exitCode = 1;
}
