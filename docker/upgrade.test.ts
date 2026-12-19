import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, inject, it } from "vitest";
import {
  cleanUp,
  databaseBefore,
  Installation,
  pushedDatabase,
  query,
  withDatabase,
} from "./harness";

afterEach(cleanUp);

const install = () => new Installation(inject("image"));

/** Rows a person would miss, in tables that exist in every version. */
const ROWS = `
  INSERT INTO User (id, name) VALUES ('u1', 'Ada');
  INSERT INTO Session (id, sessionToken, userId, expires)
    VALUES ('s1', 'ada-session', 'u1', '2999-01-01T00:00:00.000+00:00');
  INSERT INTO Repo (id, githubId, fullName, name, owner, url, notes, userId, updatedAt)
    VALUES ('r1', 42, 'ada/engine', 'engine', 'ada', 'https://github.com/ada/engine',
            'why I saved it', 'u1', '2026-01-01T00:00:00.000+00:00');
  INSERT INTO Tag (id, name, userId) VALUES ('t1', 'maths', 'u1');
  INSERT INTO RepoTag (id, repoId, tagId) VALUES ('rt1', 'r1', 't1');
  INSERT INTO Collection (id, name, userId, updatedAt)
    VALUES ('c1', 'Favourites', 'u1', '2026-01-01T00:00:00.000+00:00');
  INSERT INTO RepoCollection (id, repoId, collectionId) VALUES ('rc1', 'r1', 'c1');`;

const addRows = (database: string, more = "") =>
  withDatabase(database, (db) => db.executeMultiple(ROWS + more));

const SAVED = `
  SELECT User.name AS user, Repo.notes, Tag.name AS tag, Collection.name AS collection
  FROM Repo
  JOIN User ON User.id = Repo.userId
  JOIN RepoTag ON RepoTag.repoId = Repo.id JOIN Tag ON Tag.id = RepoTag.tagId
  JOIN RepoCollection ON RepoCollection.repoId = Repo.id
  JOIN Collection ON Collection.id = RepoCollection.collectionId`;
const ADAS_ROWS = [
  { user: "Ada", notes: "why I saved it", tag: "maths", collection: "Favourites" },
];

/** The backup files in a copy of the data folder, oldest first. */
const backupsIn = (data: string) =>
  existsSync(join(data, "backups")) ? readdirSync(join(data, "backups")).sort() : [];

const columnsOf = async (database: string, table: string) =>
  (await query(database, `SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name);

describe("starting the image on an older database", () => {
  // Sign-in is in the Rust backend now (#50), which this Node image doesn't have, and the
  // API routes are moving there too, so the image only shows that it answers with its login
  // page. The Rust image serves the rows in #88.
  it("keeps the rows of a database from the first version and answers", async () => {
    const database = databaseBefore("20260223191418");
    await addRows(database);
    const installation = install();
    installation.copyIn(database);

    await installation.serve((app) => {
      const response = app.get("/login");
      expect(response?.status).toBe(200);
    });

    expect(await query(join(installation.copyOut(), "dev.db"), SAVED)).toEqual(ADAS_ROWS);
  });

  it("keeps the commit history of a database from just before the last migration", async () => {
    const database = databaseBefore("20260707170000");
    await addRows(
      database,
      `
        INSERT INTO "Commit" (sha, repoId, authorName, authorEmail, authoredAt,
                              committerName, committerEmail, committedAt, message)
          VALUES ('aaa', 'r1', 'Ada', 'a@example.com', '2026-01-01T00:00:00.000+00:00',
                  'Ada', 'a@example.com', '2026-01-01T00:00:00.000+00:00', 'first'),
                 ('bbb', 'r1', 'Ada', 'a@example.com', '2026-01-02T00:00:00.000+00:00',
                  'Ada', 'a@example.com', '2026-01-02T00:00:00.000+00:00', 'second');
        INSERT INTO CommitParent (childSha, parentSha, parentIndex) VALUES ('bbb', 'aaa', 0);
      `,
    );
    const installation = install();
    installation.copyIn(database);

    await installation.serve();

    const migrated = join(installation.copyOut(), "dev.db");
    expect(await query(migrated, SAVED)).toEqual(ADAS_ROWS);
    expect(await query(migrated, `SELECT repoId, sha, message FROM "Commit" ORDER BY sha`)).toEqual([
      { repoId: "r1", sha: "aaa", message: "first" },
      { repoId: "r1", sha: "bbb", message: "second" },
    ]);
    expect(await query(migrated, "SELECT repoId, childSha, parentSha FROM CommitParent")).toEqual([
      { repoId: "r1", childSha: "bbb", parentSha: "aaa" },
    ]);
  });

  it("first backs it up to a timestamped file, with changes only its -wal file holds", async () => {
    const database = databaseBefore("20260223191418");
    const installation = install();
    await withDatabase(database, async (db) => {
      await db.execute("PRAGMA journal_mode = WAL");
      await db.executeMultiple(ROWS);
      // Closing the last connection moves the changes into the main file.
      installation.copyIn(database, `${database}-wal`);
    });

    await installation.serve();

    const data = installation.copyOut();
    const backups = backupsIn(data);
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatch(/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d.*\.db$/);
    const backup = join(data, "backups", backups[0]);
    expect(await query(backup, SAVED)).toEqual(ADAS_ROWS);
    // The collection sort order came with a later migration.
    expect(await columnsOf(backup, "Collection")).not.toContain("sortOrder");
    expect(await columnsOf(join(data, "dev.db"), "Collection")).toContain("sortOrder");
  });
});

describe("the backup", () => {
  it("is readable only by its owner, even in a folder that others can open", async () => {
    const database = databaseBefore("20260707170000");
    const installation = install();
    installation.copyIn(database);
    const permissions = "chmod 755 /app/data/backups && stat -c %a /app/data/backups/*.db";
    expect(installation.run("sh", "-c", permissions).output).toMatch(/^600$/m);

    const { status, output } = installation.run("sh", "-c", permissions);

    expect(status).toBe(0);
    // The backup made before the upgrade, and the one this start made.
    expect(output.match(/^600$/gm)).toHaveLength(2);
  });
});

describe("starting the image again without upgrading", () => {
  it("keeps the backup made before the upgrade and only the newest of the others", async () => {
    const database = databaseBefore("20260707170000");
    await addRows(database);
    const installation = install();
    installation.copyIn(database);

    await installation.serve();
    const [beforeUpgrade] = backupsIn(installation.copyOut());
    await installation.serve();
    const [, secondStart] = backupsIn(installation.copyOut());
    await installation.serve();

    const backups = backupsIn(installation.copyOut());
    expect(backups).toHaveLength(2);
    expect(backups[0]).toBe(beforeUpgrade);
    expect(backups[1] > secondStart).toBe(true);
  });
});

describe("starting the image without a database", () => {
  it("creates one from the migrations, and keeps it on the next start", async () => {
    const installation = install();

    await installation.serve();
    const created = installation.copyOut();
    expect(backupsIn(created)).toEqual([]);
    const tables = await query(
      join(created, "dev.db"),
      "SELECT name FROM sqlite_master WHERE name IN ('Repo', 'ClassifierLock') ORDER BY name",
    );
    expect(tables).toEqual([{ name: "ClassifierLock" }, { name: "Repo" }]);

    await addRows(join(created, "dev.db"));
    installation.copyIn(join(created, "dev.db"));
    await installation.serve();
    expect(await query(join(installation.copyOut(), "dev.db"), SAVED)).toEqual(ADAS_ROWS);
  });
});

describe("a migration that fails", () => {
  it("stops the container with a clear message and leaves the backup in place", async () => {
    const database = databaseBefore("20260707160000");
    // The next migration creates this table, so it will fail.
    await addRows(database, "CREATE TABLE ClassifierLock (inTheWay TEXT);");
    const installation = install();
    installation.copyIn(database);

    const first = installation.run();

    expect(first.status).toBe(1);
    const data = installation.copyOut();
    const backups = backupsIn(data);
    expect(backups).toHaveLength(1);
    expect(first.output).toContain("RepoVault did not start.");
    expect(first.output).toContain("The migration failed.");
    expect(first.output).toContain(`/app/data/backups/${backups[0]}`);
    expect(await query(join(data, "backups", backups[0]), SAVED)).toEqual(ADAS_ROWS);
    expect(await query(join(data, "dev.db"), SAVED)).toEqual(ADAS_ROWS);

    // Starting again must not bury the good backup under copies of the failed database.
    const second = installation.run();

    expect(second.status).toBe(1);
    expect(second.output).toContain("20260707160000_cost01_classifier_lock did not finish");
    expect(backupsIn(installation.copyOut())).toEqual(backups);
  });
});

describe("a database made with `prisma db push`", () => {
  it("is refused unchanged, and starts with its rows after the manual step", async () => {
    const database = pushedDatabase();
    // As if `db push` had run on an older schema.
    await addRows(database, "DROP TABLE ClassifierLock;");
    const installation = install();
    installation.copyIn(database);

    const refused = installation.run();

    expect(refused.status).toBe(1);
    expect(refused.output).toContain("RepoVault did not start.");
    expect(refused.output).toContain("docker compose stop app");
    expect(refused.output).toContain("docker compose cp app:/app/data");
    expect(refused.output).toContain("app prisma db push");
    expect(refused.output).toContain("Do not add --accept-data-loss");
    expect(refused.output).toContain("app record-migrations");
    const data = installation.copyOut();
    const schema = "SELECT name, sql FROM sqlite_master ORDER BY name";
    expect(await query(join(data, "dev.db"), schema)).toEqual(await query(database, schema));
    expect(await query(join(data, "dev.db"), SAVED)).toEqual(ADAS_ROWS);

    // Recording the migrations now would hide that a table is missing.
    const tooEarly = installation.run("record-migrations");
    expect(tooEarly.status).toBe(1);
    expect(tooEarly.output).toContain("does not match this version");
    // This command does not start the app, so it must not say that the app did not start.
    expect(tooEarly.output).not.toContain("RepoVault did not start.");

    expect(installation.run("prisma", "db", "push").status).toBe(0);
    expect(installation.run("record-migrations").status).toBe(0);
    await installation.serve();
    expect(await query(join(installation.copyOut(), "dev.db"), SAVED)).toEqual(ADAS_ROWS);
  });

  it("is refused the same way when one later migration was recorded", async () => {
    const database = pushedDatabase();
    // One `prisma migrate` command among the pushes leaves a history without the first migration.
    await addRows(
      database,
      `
        DROP TABLE ClassifierLock;
        CREATE TABLE _prisma_migrations (
          id TEXT PRIMARY KEY NOT NULL, checksum TEXT NOT NULL, finished_at DATETIME,
          migration_name TEXT NOT NULL, logs TEXT, rolled_back_at DATETIME,
          started_at DATETIME NOT NULL DEFAULT current_timestamp,
          applied_steps_count INTEGER UNSIGNED NOT NULL DEFAULT 0
        );
        INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count)
          VALUES ('m1', '', 1775000000000, '20260320000000_add_ai_settings_and_usage', 1);
      `,
    );
    const installation = install();
    installation.copyIn(database);

    const refused = installation.run();

    expect(refused.status).toBe(1);
    expect(refused.output).toContain("app prisma db push");
    expect(refused.output).not.toContain("The migration failed.");
    expect(backupsIn(installation.copyOut())).toEqual([]);

    expect(installation.run("prisma", "db", "push").status).toBe(0);
    expect(installation.run("record-migrations").status).toBe(0);
    await installation.serve();
    expect(await query(join(installation.copyOut(), "dev.db"), SAVED)).toEqual(ADAS_ROWS);
  });
});
