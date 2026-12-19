import { createClient } from "@libsql/client";
import { afterAll, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { upstreamClient } from "./harness/upstream";

/** Requests sent together. Their answers depend on their order, so they have no golden files. */

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

// Two requests alone often miss each other, so this sends many, each for its own finding. A backend
// with several threads overlaps them.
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
    findings.map((_, index) => {
      const url = urlFor(servers, `/api/security/reports/report-done/findings/${index}`);
      return fetch(url, {
        method: "PATCH",
        headers: { ...session, origin: new URL(url).origin, "content-type": "application/json" },
        body: JSON.stringify({ status: "dismissed", reviewNote: `Note ${index}` }),
      });
    }),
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

it("keeps one row of AI settings for a user whose first saves arrive at once", async () => {
  await database.reset(SEED);
  await client.execute("DELETE FROM ai_settings WHERE user_id = 'user-ada'");
  const paths = Array(20).fill("/api/settings/ai");

  const answers = await sendAtOnce("PUT", paths, (index) => ({ model: `model-${index}` }));

  expect(answers).toEqual(Array(20).fill({ status: 200, body: { success: true } }));
  expect(await count("SELECT count(*) AS count FROM ai_settings WHERE user_id = 'user-ada'")).toBe(1);
});

it("lets a user run two scans at most when many start at once", async () => {
  await database.reset(SEED);
  // The seeded scan that is still running would count as one.
  await client.execute("UPDATE SecurityReport SET status = 'failed' WHERE status = 'running'");
  // GitHub answers slowly, so the scans that start are still running while the others ask.
  const upstream = upstreamClient(upstreamUrl);
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/repos/acme/alpha/tarball",
      reply: { status: 404, json: { message: "Not Found" }, delayMs: 3_000 },
    },
  ]);
  const scan = {
    repoName: "acme/alpha",
    repoUrl: "https://github.com/acme/alpha",
    isExternal: false,
    preset: "quick",
    selectedTests: ["secrets"],
  };

  const answers = await sendAtOnce("POST", Array(20).fill("/api/security/reports"), () => scan);

  expect(answers.filter(({ status }) => status === 201)).toHaveLength(2);
  expect(answers.filter(({ status }) => status !== 201)).toEqual(
    Array(18).fill({
      status: 429,
      body: { error: "Maximum concurrent reports reached. Wait for current scans to finish." },
    }),
  );
  expect(await count("SELECT count(*) AS count FROM SecurityReport WHERE status IN ('pending', 'running')")).toBe(2);

  // The next case may not see these scans' requests.
  for (let waited = 0; await count("SELECT count(*) AS count FROM SecurityReport WHERE status IN ('pending', 'running')"); waited += 100) {
    if (waited > 20_000) throw new Error("The scans didn't end");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await upstream.takeRequests();
}, 30_000);

it("makes one project when many requests ask for the same new name at once", async () => {
  await database.reset(SEED);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/projects"), () => ({ name: "Twins" }));

  expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
  expect(answers.filter(({ status }) => status !== 201)).toEqual(
    Array(19).fill({ status: 400, body: { error: "Project with this name already exists" } }),
  );
  expect(await count("SELECT count(*) AS count FROM Project WHERE name = 'Twins'")).toBe(1);
});

it("lets only one of two projects take the same new name at once", async () => {
  await database.reset(SEED);
  const paths = ["/api/projects/project-site", "/api/projects/project-docs"];

  const answers = await sendAtOnce("PATCH", paths, () => ({ name: "Twins" }));

  expect(answers.map(({ status }) => status).sort()).toEqual([200, 400]);
  expect(answers.find(({ status }) => status === 400)?.body).toEqual({
    error: "Project with this name already exists",
  });
  expect(await count("SELECT count(*) AS count FROM Project WHERE name = 'Twins'")).toBe(1);
});

it("saves a repo from GitHub once, and puts it in a project once, when many requests add it at once", async () => {
  await database.reset(SEED);
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/repos/acme/new",
      reply: {
        json: {
          id: 2001,
          name: "new",
          full_name: "acme/new",
          owner: { login: "acme" },
          html_url: "https://github.com/acme/new",
        },
      },
    },
  ]);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/projects/project-pinned/repos"), () => ({
    repoFullName: "acme/new",
    status: "using",
  }));
  await upstream.takeRequests();

  expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
  expect(answers.filter(({ status }) => status !== 201)).toEqual(
    Array(19).fill({ status: 409, body: { error: "Repo is already in this project" } }),
  );
  expect(await count("SELECT count(*) AS count FROM Repo WHERE githubId = 2001")).toBe(1);
  expect(await count("SELECT count(*) AS count FROM ProjectRepo WHERE projectId = 'project-pinned'")).toBe(1);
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

it("starts one sync of a repo when many requests ask at once", async () => {
  await database.reset(SEED);
  await client.execute(
    "INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, updatedAt) VALUES " +
      "('repo-twins', 3001, 'acme/twins', 'twins', 'acme', 'https://github.com/acme/twins', 'user-ada', " +
      "'2026-01-01T09:00:00.000+00:00', '2026-01-01T09:00:00.000+00:00')",
  );
  // GitHub's rate limit lasts a few more seconds, so the sync that starts waits for it and
  // is still running when the last request arrives. Then GitHub no longer has the repo,
  // so the sync fails and nothing is left running.
  const upstream = upstreamClient(upstreamUrl);
  const url = "https://api.github.com/repos/acme/twins";
  await upstream.stub([
    {
      method: "GET",
      url,
      times: 1,
      reply: {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 2) },
        json: { message: "API rate limit exceeded" },
      },
    },
    { method: "GET", url, reply: { status: 404, json: { message: "Not Found" } } },
  ]);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/sync/repo/acme/twins"), () => ({}));

  const started = answers.filter(({ status }) => status === 202);
  expect(started).toHaveLength(1);
  const { jobId } = started[0].body as { jobId: string };
  expect(answers.filter(({ status }) => status !== 202)).toEqual(
    Array(19).fill({ status: 409, body: { error: "Sync already in flight", existingJobId: jobId } }),
  );
  await expect
    .poll(async () => (await client.execute("SELECT id, status FROM SyncJob WHERE repoId = 'repo-twins'")).rows, {
      timeout: 15_000,
    })
    .toEqual([expect.objectContaining({ id: jobId, status: "failed" })]);
  expect((await upstream.takeRequests()).map(({ url: asked }) => asked)).toEqual([url, url]);
}, 30_000);

it("classifies a repo's commits once when many requests ask at once", async () => {
  await database.reset(SEED);
  // GitHub takes a second over each commit's files, so the run that starts is still going
  // when the last request arrives.
  const upstream = upstreamClient(upstreamUrl);
  const diff = (sha: string) => ({
    method: "GET",
    url: `https://api.github.com/repos/acme/alpha/commits/${sha}`,
    reply: { delayMs: 1000, json: { sha, files: [] } },
  });
  const labels = [
    { sha: "sha-second", type: "feat", domains: [], explanation: null },
    { sha: "sha-first", type: "chore", domains: [], explanation: null },
  ];
  await upstream.stub([
    diff("sha-first"),
    diff("sha-second"),
    {
      method: "POST",
      url: "https://api.anthropic.com/v1/messages",
      reply: {
        json: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-haiku-4-5-20251001",
          content: [{ type: "text", text: JSON.stringify({ results: labels }) }],
          stop_reason: "end_turn",
          usage: { input_tokens: 900, output_tokens: 80 },
        },
      },
    },
  ]);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/classify/repo/acme/alpha"), () => ({}));

  expect(answers).toEqual(Array(20).fill({ status: 202, body: { accepted: true, repoId: "repo-alpha" } }));
  await expect
    .poll(async () => count("SELECT count(*) AS count FROM ClassifierLock"), { timeout: 15_000 })
    .toBe(0);
  const asked = (await upstream.takeRequests()).map(({ url }) => url).sort();
  expect(asked).toEqual([
    "https://api.anthropic.com/v1/messages",
    "https://api.github.com/repos/acme/alpha/commits/sha-first",
    "https://api.github.com/repos/acme/alpha/commits/sha-second",
  ]);
  expect(await count("SELECT count(*) AS count FROM ai_usage WHERE feature = 'classifier'")).toBe(1);
  expect(
    await count("SELECT count(*) AS count FROM CommitClassification WHERE repoId = 'repo-alpha' AND status = 'classified'"),
  ).toBe(2);
}, 30_000);

/** A repo as GitHub lists it among the user's starred repos. */
const starred = (id: number, name: string, topics: string[]) => ({
  id,
  name,
  full_name: `acme/${name}`,
  owner: { login: "acme" },
  html_url: `https://github.com/acme/${name}`,
  topics,
});

it("saves each starred repo once, with one of each tag, when many imports run at once", async () => {
  await database.reset(SEED);
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/user/starred?per_page=100&sort=updated&direction=desc",
      reply: { json: [starred(2001, "gadget", ["cli"]), starred(2002, "widget", ["cli", "tools"])] },
    },
  ]);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/import/stars"), () => ({}));
  await upstream.takeRequests();

  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200]));
  const stats = answers.map(({ body }) => body.stats as { created: number; tagsCreated: number });
  expect(stats.reduce((sum, { created }) => sum + created, 0)).toBe(2);
  expect(stats.reduce((sum, { tagsCreated }) => sum + tagsCreated, 0)).toBe(2);
  expect(await count("SELECT count(*) AS count FROM Repo WHERE githubId IN (2001, 2002)")).toBe(2);
  expect(await count("SELECT count(*) AS count FROM Tag WHERE userId = 'user-ada' AND name IN ('cli', 'tools')")).toBe(2);
  expect(
    await count(
      "SELECT count(*) AS count FROM RepoTag rt JOIN Repo r ON r.id = rt.repoId WHERE r.githubId IN (2001, 2002)",
    ),
  ).toBe(3);
});

it("saves a repo by its name once when many requests ask for it at once", async () => {
  await database.reset(SEED);
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/repos/acme/new",
      reply: { json: { ...starred(2001, "new", []), stargazers_count: 3 } },
    },
  ]);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/repos/import-single"), () => ({ fullName: "acme/new" }));
  await upstream.takeRequests();

  expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200, 201]));
  expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1);
  expect(await count("SELECT count(*) AS count FROM Repo WHERE githubId = 2001")).toBe(1);
});

it("saves each person the user follows once when many imports run at once", async () => {
  await database.reset(SEED);
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/user/following?per_page=100",
      reply: { json: [{ login: "hopper" }, { login: "ritchie" }] },
    },
  ]);

  const answers = await sendAtOnce("POST", Array(20).fill("/api/import/following"), () => ({}));
  await upstream.takeRequests();

  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200]));
  expect(answers.reduce((sum, { body }) => sum + (body.imported as number), 0)).toBe(2);
  expect(
    await count("SELECT count(*) AS count FROM FollowedUser WHERE userId = 'user-ada' AND login IN ('hopper', 'ritchie')"),
  ).toBe(2);
});
