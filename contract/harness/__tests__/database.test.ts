// @vitest-environment node
import { createClient } from "@libsql/client";
import { beforeEach, describe, expect, it } from "vitest";
import { connect, diff } from "../database";

const SEED = {
  User: [{ id: "user-ada" }],
  Tag: [
    { id: "tag-rust", name: "rust", userId: "user-ada" },
    { id: "tag-old", name: "old", userId: "user-ada" },
  ],
};

describe("contract database", () => {
  const client = createClient({ url: "file::memory:" });
  const database = connect(client);

  beforeEach(async () => {
    await client.executeMultiple(`
      DROP TABLE IF EXISTS Tag; DROP TABLE IF EXISTS User; DROP TABLE IF EXISTS _prisma_migrations;
      DROP TABLE IF EXISTS AIUsage;
      CREATE TABLE AIUsage (id INTEGER PRIMARY KEY AUTOINCREMENT, feature TEXT);
      CREATE TABLE User (id TEXT PRIMARY KEY);
      CREATE TABLE Tag (id TEXT PRIMARY KEY, name TEXT, userId TEXT REFERENCES User(id));
      CREATE TABLE _prisma_migrations (id TEXT);
      INSERT INTO _prisma_migrations VALUES ('kept');
    `);
  });

  it("replaces all data with the seed and keeps the migration history", async () => {
    await database.reset(SEED);
    await client.execute("INSERT INTO Tag VALUES ('tag-left-over', 'x', 'user-ada')");
    await database.reset(SEED);
    expect((await client.execute("SELECT id FROM Tag ORDER BY id")).rows.map((row) => row.id)).toEqual([
      "tag-old",
      "tag-rust",
    ]);
    expect((await client.execute("SELECT * FROM _prisma_migrations")).rows).toHaveLength(1);
  });

  it("restarts automatic numbers, so every case gets the same ones", async () => {
    for (let run = 0; run < 2; run++) {
      await database.reset(SEED);
      await client.execute("INSERT INTO AIUsage (feature) VALUES ('chat')");
      expect((await client.execute("SELECT id FROM AIUsage")).rows.map((row) => row.id)).toEqual([1]);
    }
  });

  it("refuses to wipe a database that holds somebody else's data", async () => {
    await client.execute("INSERT INTO User VALUES ('a-real-user')");
    await expect(database.reset(SEED)).rejects.toThrow(/a-real-user/);
    expect((await client.execute("SELECT * FROM User")).rows).toHaveLength(1);
  });

  it("wipes a user that a case signed in next to the seeded ones", async () => {
    await database.reset(SEED);
    await client.execute("INSERT INTO User VALUES ('signed-in-by-a-case')");
    await database.reset(SEED);
    const { rows } = await client.execute("SELECT id FROM User WHERE id = 'signed-in-by-a-case'");
    expect(rows).toEqual([]);
  });

  it("lists the rows that were added, changed and deleted, and nothing else", async () => {
    await database.reset(SEED);
    const before = await database.snapshot();
    expect(diff(before, await database.snapshot())).toEqual({});
    await client.executeMultiple(`
      INSERT INTO Tag VALUES ('tag-new', 'new', 'user-ada');
      UPDATE Tag SET name = 'Rust' WHERE id = 'tag-rust';
      DELETE FROM Tag WHERE id = 'tag-old';
    `);
    expect(diff(before, await database.snapshot())).toEqual({
      Tag: {
        added: [{ id: "tag-new", name: "new", userId: "user-ada" }],
        changed: [{ key: { id: "tag-rust" }, from: { name: "rust" }, to: { name: "Rust" } }],
        deleted: [{ id: "tag-old", name: "old", userId: "user-ada" }],
      },
    });
  });
});
