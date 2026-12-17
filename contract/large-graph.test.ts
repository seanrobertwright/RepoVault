import { createClient } from "@libsql/client";
import { afterAll, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";

/** A graph too big for a golden file. */

const { servers, databaseUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);

afterAll(() => client.close());

const COMMITS = 10_000;

/** The stored layout, as `sha lane row` lines, in SHA order. */
const storedLayout = async () =>
  (
    await client.execute(
      "SELECT commitSha, laneIdx, y FROM CommitLayout WHERE repoId = 'repo-alpha' ORDER BY commitSha",
    )
  ).rows.map((row) => `${row.commitSha} ${row.laneIdx} ${row.y}`);

it.each([
  ["the repo viewer", "/api/sync/repo/acme/alpha/graph"],
  ["the graph page", "/api/pages/viewer/graph?owner=acme&repo=alpha"],
])("%s loads a graph of 10,000 commits without computing its stored layout again", async (_, path) => {
  await database.reset(SEED);
  // A chain of commits after the seeded ones. Each is stored in a place that the layout
  // wouldn't give it, so a layout computed again would move them all.
  await client.execute(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${COMMITS - 2})
    INSERT INTO "Commit" (sha, repoId, authorName, authorEmail, authoredAt, committerName, committerEmail, committedAt, message)
    SELECT printf('sha-%05d', i), 'repo-alpha', 'Ada', 'ada@example.com', '2026-02-01T09:00:00.000+00:00',
      'Ada', 'ada@example.com', strftime('%Y-%m-%dT%H:%M:%S.000+00:00', '2026-02-01 09:00:00', '+' || i || ' minutes'),
      'Commit ' || i
    FROM n`);
  await client.execute(`
    INSERT INTO CommitParent (repoId, childSha, parentSha, parentIndex)
    SELECT 'repo-alpha', sha,
      CASE WHEN sha = 'sha-00001' THEN 'sha-second' ELSE printf('sha-%05d', CAST(substr(sha, 5) AS INTEGER) - 1) END, 0
    FROM "Commit" WHERE repoId = 'repo-alpha' AND sha GLOB 'sha-[0-9]*'`);
  await client.execute(`
    INSERT INTO CommitLayout (repoId, commitSha, x, y, laneIdx, layoutVersion)
    SELECT 'repo-alpha', sha, rowid % 3, ${COMMITS} - rowid, rowid % 3, 1 FROM "Commit" WHERE repoId = 'repo-alpha'`);
  const before = await storedLayout();
  expect(before).toHaveLength(COMMITS);

  const response = await fetch(urlFor(servers, path), { headers: await signIn(client, "user-ada") });

  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    positions: { sha: string; laneIdx: number; row: number }[];
    edges: unknown[];
    commitMeta: unknown[];
  };
  const answered = body.positions
    .map(({ sha, laneIdx, row }) => `${sha} ${laneIdx} ${row}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  expect(answered).toEqual(before);
  expect(body.edges).toHaveLength(COMMITS - 1);
  expect(body.commitMeta).toHaveLength(COMMITS);
  expect(await storedLayout()).toEqual(before);
});
