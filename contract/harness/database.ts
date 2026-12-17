import type { Client, InValue } from "@libsql/client";
import type { Json } from "./mask";

type Row = Record<string, Json>;
/** Rows to insert, by table. Tables are filled in this order. */
export type Seed = Record<string, Array<Record<string, InValue>>>;
/** Every row of every table, by the JSON of its primary key. */
type Snapshot = Map<string, Map<string, { key: Row; row: Row }>>;

interface TableChanges {
  added?: Row[];
  changed?: Array<{ key: Row; from: Row; to: Row }>;
  deleted?: Row[];
}

/** SQLite's own tables, and where each backend records its migrations. */
const NOT_DATA = "name NOT LIKE 'sqlite_%' AND name NOT IN ('_prisma_migrations', '_sqlx_migrations')";

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

const toJson = (value: unknown): Json =>
  value instanceof ArrayBuffer ? Buffer.from(value).toString("base64") : (value as Json);

/** Reads and resets the database file that the backend under test has open. */
export function connect(client: Client) {
  async function tables(): Promise<string[]> {
    const { rows } = await client.execute(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND ${NOT_DATA} ORDER BY name`,
    );
    return rows.map((row) => String(row.name));
  }

  return {
    tables,

    /** Deletes all data, then inserts the seed. */
    async reset(seed: Seed): Promise<void> {
      // The suite can be pointed at any database file, so make sure it's a test one:
      // empty, or holding the seeded users, next to any that a case signed in.
      const ours = new Set(seed.User.map((user) => user.id));
      const { rows: users } = await client.execute("SELECT id FROM User");
      const seeded = users.some((user) => ours.has(user.id as string));
      const stranger = users.find((user) => !ours.has(user.id as string));
      if (stranger && !seeded) {
        throw new Error(
          `The contract suite deletes all data, and this database has a user it didn't create (${stranger.id}). Point it at an empty one.`,
        );
      }

      // Holds the last automatic number of each table, and exists once a table uses them.
      const { rows: counters } = await client.execute(
        "SELECT name FROM sqlite_master WHERE name = 'sqlite_sequence'",
      );

      await client.batch(
        [
          "PRAGMA defer_foreign_keys = ON",
          ...(await tables()).map((table) => `DELETE FROM ${quote(table)}`),
          ...counters.map(() => "DELETE FROM sqlite_sequence"),
          ...Object.entries(seed).flatMap(([table, rows]) =>
            rows.map((row) => ({
              sql: `INSERT INTO ${quote(table)} (${Object.keys(row).map(quote).join(", ")})
                    VALUES (${Object.keys(row).map(() => "?").join(", ")})`,
              args: Object.values(row),
            })),
          ),
        ],
        "write",
      );
    },

    async snapshot(): Promise<Snapshot> {
      const snapshot: Snapshot = new Map();
      for (const table of await tables()) {
        const info = await client.execute(`PRAGMA table_info(${quote(table)})`);
        const keys = info.rows.filter((column) => Number(column.pk) > 0).map((column) => String(column.name));
        // In the order the rows were added, because new IDs sort randomly.
        const { rows, columns } = await client.execute(`SELECT * FROM ${quote(table)} ORDER BY rowid`);
        snapshot.set(
          table,
          new Map(
            rows.map((found) => {
              const row = Object.fromEntries(columns.map((column) => [column, toJson(found[column])]));
              const key = keys.length > 0 ? pick(row, keys) : row;
              return [JSON.stringify(key), { key, row }];
            }),
          ),
        );
      }
      return snapshot;
    },
  };
}

const pick = (row: Row, columns: string[]): Row =>
  Object.fromEntries(columns.map((column) => [column, row[column]]));

/** The tables that differ between two snapshots, with the rows that make the difference. */
export function diff(before: Snapshot, after: Snapshot): Record<string, TableChanges> {
  const changes: Record<string, TableChanges> = {};
  for (const table of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(table) ?? new Map<string, { key: Row; row: Row }>();
    const now = after.get(table) ?? new Map<string, { key: Row; row: Row }>();

    const added = [...now].filter(([key]) => !old.has(key)).map(([, { row }]) => row);
    const deleted = [...old].filter(([key]) => !now.has(key)).map(([, { row }]) => row);
    const changed = [...now].flatMap(([id, { key, row }]) => {
      const from = old.get(id)?.row;
      if (!from) return [];
      const columns = Object.keys(row).filter((column) => from[column] !== row[column]);
      return columns.length > 0 ? [{ key, from: pick(from, columns), to: pick(row, columns) }] : [];
    });

    if (added.length + deleted.length + changed.length > 0) {
      changes[table] = {
        ...(added.length > 0 && { added }),
        ...(changed.length > 0 && { changed }),
        ...(deleted.length > 0 && { deleted }),
      };
    }
  }
  return changes;
}
