import { createClient } from "@libsql/client";
import { afterAll, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";

/** Requests sent together. Their answers depend on their order, so they have no golden files. */

const { servers, databaseUrl } = inject("contract");
// The route these send to is still in Next.js.
const baseUrl = servers.next;
const client = createClient({ url: databaseUrl });
const database = connect(client);

afterAll(() => client.close());

// Two requests alone often miss each other, so this sends many, each for its own finding. Next.js
// still rarely overlaps them, so the test of its route handler covers that. A backend with several
// threads does overlap them.
it("keeps simultaneous changes to different findings of a report", async () => {
  await database.reset(SEED);
  const findings = Array.from({ length: 30 }, (_, index) => ({
    testId: "secrets",
    testName: "secrets",
    severity: "high",
    message: `API key ${index}`,
  }));
  await client.execute({
    sql: "UPDATE SecurityReport SET findings = ? WHERE id = 'report-done'",
    args: [JSON.stringify(findings)],
  });
  const session = await signIn(client, "user-ada");

  const responses = await Promise.all(
    findings.map((_, index) =>
      fetch(`${baseUrl}/api/security/reports/report-done/findings/${index}`, {
        method: "PATCH",
        headers: { ...session, origin: baseUrl, "content-type": "application/json" },
        body: JSON.stringify({ status: "dismissed", reviewNote: `Note ${index}` }),
      }),
    ),
  );
  expect(new Set(responses.map(({ status }) => status))).toEqual(new Set([200]));

  const { rows } = await client.execute(
    "SELECT findings, reviewedScore, reviewedGrade FROM SecurityReport WHERE id = 'report-done'",
  );
  const saved = JSON.parse(String(rows[0].findings)) as Array<{ status?: string; reviewNote?: string }>;
  expect(saved.map(({ status, reviewNote }) => [status, reviewNote])).toEqual(
    findings.map((_, index) => ["dismissed", `Note ${index}`]),
  );
  // The score belongs to the same state as the findings.
  expect(rows[0]).toMatchObject({ reviewedScore: 100, reviewedGrade: "healthy" });
});

/** Sends the same change many times at once, as the signed-in user, and returns the statuses and bodies. */
async function sendAtOnce(method: string, paths: string[], json: (index: number) => object) {
  const session = await signIn(client, "user-ada");
  const responses = await Promise.all(
    paths.map((path, index) => {
      const url = urlFor(servers, path);
      return fetch(url, {
        method,
        headers: { ...session, origin: new URL(url).origin, "content-type": "application/json" },
        body: JSON.stringify(json(index)),
      });
    }),
  );
  return Promise.all(responses.map(async (response) => ({ status: response.status, body: await response.json() })));
}

const count = async (sql: string) => Number((await client.execute(sql)).rows[0].count);

it.each([
  ["collection", "/api/collections", "SELECT count(*) AS count FROM Collection WHERE name = 'Twins'", "Collection"],
  ["tag", "/api/tags", "SELECT count(*) AS count FROM Tag WHERE name = 'Twins'", "Tag"],
])("makes one %s when many requests ask for the same new name at once", async (_kind, path, rows, noun) => {
  await database.reset(SEED);

  const answers = await sendAtOnce("POST", Array(20).fill(path), () => ({ name: "Twins" }));

  expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
  expect(answers.filter(({ status }) => status !== 201)).toEqual(
    Array(19).fill({ status: 400, body: { error: `${noun} already exists` } }),
  );
  expect(await count(rows)).toBe(1);
});

it("lets only one of two collections take the same new name at once", async () => {
  await database.reset(SEED);
  const paths = ["/api/collections/collection-work", "/api/collections/collection-later"];

  const answers = await sendAtOnce("PATCH", paths, () => ({ name: "Twins" }));

  expect(answers.map(({ status }) => status).sort()).toEqual([200, 400]);
  expect(answers.find(({ status }) => status === 400)?.body).toEqual({ error: "Collection already exists" });
  expect(await count("SELECT count(*) AS count FROM Collection WHERE name = 'Twins'")).toBe(1);
});

it.each([
  ["feedback", "/api/feedback", { repoFullName: "acme/twins", feedback: "up" }, "RecommendationFeedback"],
  ["dismissal", "/api/dismissed", { repoFullName: "acme/twins" }, "DismissedRepo"],
])("keeps one %s of a repo when many requests give it at once", async (_kind, path, json, table) => {
  await database.reset(SEED);

  const answers = await sendAtOnce("POST", Array(20).fill(path), () => json);

  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200]));
  // Each answer names the one row there is.
  expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1);
  expect(await count(`SELECT count(*) AS count FROM ${table} WHERE repoFullName = 'acme/twins'`)).toBe(1);
});

it("saves one entry when Scout's suggestion is saved many times at once", async () => {
  await database.reset(SEED);
  const suggestion = {
    githubId: 2002,
    fullName: "acme/twins",
    name: "twins",
    owner: "acme",
    url: "https://github.com/acme/twins",
    collectionId: "collection-work",
  };

  const answers = await sendAtOnce("POST", Array(20).fill("/api/chat/save-repo"), () => suggestion);

  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([201]));
  expect(new Set(answers.map(({ body }) => body.repo.id)).size).toBe(1);
  expect(await count("SELECT count(*) AS count FROM Repo WHERE githubId = 2002")).toBe(1);
  expect(
    await count(
      "SELECT count(*) AS count FROM RepoCollection rc JOIN Repo r ON r.id = rc.repoId WHERE r.githubId = 2002",
    ),
  ).toBe(1);
});
