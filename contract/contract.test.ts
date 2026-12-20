import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createClient } from "@libsql/client";
import { afterAll, describe, expect, inject, it } from "vitest";
import { actionsCases } from "./cases/actions";
import { aiCases } from "./cases/ai";
import { authCases } from "./cases/auth";
import { chatCases } from "./cases/chat";
import { classifyCases } from "./cases/classify";
import { codeCases } from "./cases/code";
import { collectionCases } from "./cases/collections";
import { instanceCases } from "./cases/instance";
import { compareCases } from "./cases/compare";
import { exportCases } from "./cases/exports";
import { graphCases } from "./cases/graph";
import { importCases } from "./cases/imports";
import { insightCases } from "./cases/insights";
import { issueCases } from "./cases/issues";
import { manageCases } from "./cases/manage";
import { notificationCases } from "./cases/notifications";
import { pageCases } from "./cases/pages";
import { peopleCases } from "./cases/people";
import { projectCases } from "./cases/projects";
import { localSkillCases, scanCases } from "./cases/scans";
import { repoCases } from "./cases/repos";
import { pullCases } from "./cases/pulls";
import { securityCases } from "./cases/security";
import { syncCases } from "./cases/sync";
import { tagCases } from "./cases/tags";
import { trendingCases } from "./cases/trending";
import getMayChange from "./get-may-change.json";
import { describeFile } from "./harness/binary";
import { originHeader } from "./harness/browser";
import { type ContractCase, goldenName, servesPath } from "./harness/case";
import { connect, diff } from "./harness/database";
import { createGolden } from "./harness/golden";
import { createMask, type Json, scrub } from "./harness/mask";
import { SEED, SEEDED_IDS } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { upstreamClient } from "./harness/upstream";
import intendedDifferences from "./intended-differences.json";

const AREAS: Record<string, ContractCase[]> = {
  actions: actionsCases,
  ai: aiCases,
  auth: authCases,
  chat: chatCases,
  classify: classifyCases,
  code: codeCases,
  collections: collectionCases,
  instance: instanceCases,
  compare: compareCases,
  exports: exportCases,
  graph: graphCases,
  imports: importCases,
  insights: insightCases,
  issues: issueCases,
  "local-skills": localSkillCases,
  manage: manageCases,
  notifications: notificationCases,
  pages: pageCases,
  people: peopleCases,
  projects: projectCases,
  scans: scanCases,
  repos: repoCases,
  pulls: pullCases,
  security: securityCases,
  sync: syncCases,
  tags: tagCases,
  trending: trendingCases,
};
const CASES = Object.entries(AREAS).flatMap(([area, cases]) =>
  cases.map((contractCase) => ({ ...contractCase, golden: goldenName(area, contractCase) })),
);

/** The headers that callers and browsers act on. Every other header is the server's business. */
const HEADERS = [
  "cache-control",
  "content-disposition",
  "content-security-policy",
  "content-type",
  "location",
  "referrer-policy",
  "retry-after",
  "set-cookie",
  "x-content-type-options",
  "x-frame-options",
];

/**
 * GitHub sends the browser back to this `GET`, which has to sign the user in. It is the
 * one `GET` that may change the user's own data.
 */
const SIGN_IN_CALLBACK = "GET /api/auth/callback/github";

/**
 * The GitHub response cache. Its rows hold whatever GitHub answered and when, so golden
 * files leave it out. github.test.ts shows what the cache does.
 */
const CACHES = new Set(["github_response_cache"]);

const { baseUrl, databaseUrl, upstreamUrl, homeDir, update } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);
const golden = createGolden({
  dir: resolve("contract/golden"),
  update,
  differences: intendedDifferences,
});

afterAll(() => client.close());

/**
 * The server's address changes on every run, so recordings name it `<server>`. The
 * fake upstream server's address stands for the real one it serves, as in a redirect to
 * a signed download address on another site.
 */
const withoutServers = (value: Json): Json =>
  JSON.parse(
    [baseUrl]
      .reduce(
        (text, server) =>
          text.replaceAll(server, "<server>").replaceAll(encodeURIComponent(server), "<server>"),
        JSON.stringify(value),
      )
      .replaceAll(`${upstreamUrl}/`, "https://"),
  ) as Json;

/**
 * The server's home folder changes on every run, so recordings name it `<home>`, also
 * where JSON text holds it with its backslashes escaped.
 */
const withoutHome = (value: Json): Json => {
  if (homeDir === null) return value;
  const escaped = JSON.stringify(homeDir).slice(1, -1);
  const inJsonText = JSON.stringify(escaped).slice(1, -1);
  return JSON.parse(
    JSON.stringify(value).replaceAll(inJsonText, "<home>").replaceAll(escaped, "<home>"),
  ) as Json;
};

/** Empties the server's home folder, then writes the case's files in it. */
function prepareHome(files: Record<string, string> | undefined) {
  if (homeDir === null) {
    if (files) throw new Error("The case puts files in the server's home folder. Set CONTRACT_HOME_DIR.");
    return;
  }
  for (const entry of readdirSync(homeDir)) rmSync(join(homeDir, entry), { recursive: true, force: true });
  for (const [path, content] of Object.entries(files ?? {})) {
    mkdirSync(dirname(join(homeDir, path)), { recursive: true });
    writeFileSync(join(homeDir, path), content);
  }
}

/** The headers without those a case leaves out by setting them to `null`. */
const dropNullHeaders = (headers: Record<string, string | null>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== null),
  );

/**
 * A stream of server-sent events as a list of `{ event, data }`, with each `data` read as
 * JSON, so that the IDs and times in it are masked as in any other answer.
 */
function readEvents(text: string): Json[] {
  return text
    .split(/\n\n+/)
    .filter((block) => block.trim() !== "")
    .map((block) => {
      const lines = block.split("\n");
      const field = (name: string) =>
        lines
          .filter((line) => line.startsWith(`${name}: `))
          .map((line) => line.slice(name.length + 2))
          .join("\n");
      const data = field("data");
      let parsed: Json = data;
      try {
        parsed = JSON.parse(data) as Json;
      } catch {
        // Kept as text, so the golden file shows what was sent.
      }
      return { event: field("event"), data: parsed };
    });
}

/** How long work that a request started in the background may take. */
const SETTLE_LIMIT_MS = 30_000;

/**
 * How long `sql` must go on returning no rows. One piece of background work can start the
 * next a moment after the first looks finished: a sync lays out its commits, and only then
 * does its classification take the repo's lock.
 */
const SETTLE_QUIET_MS = 500;

/**
 * Waits until `sql` returns no rows, and still none `SETTLE_QUIET_MS` later, which means
 * that the work a request started has ended.
 */
async function settle(sql: string) {
  const deadline = Date.now() + SETTLE_LIMIT_MS;
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const busy = async () => (await client.execute(sql)).rows.length > 0;
  for (;;) {
    while (await busy()) {
      if (Date.now() > deadline) throw new Error(`The work in the background didn't end: ${sql}`);
      await pause(100);
    }
    await pause(SETTLE_QUIET_MS);
    if (!(await busy())) return;
  }
}

/** The changes, with `<varies>` for each value of the named columns that isn't null. */
function withoutVaryingValues<T>(changes: T, columns: string[]): T {
  const replace = (value: Json): Json => {
    if (Array.isArray(value)) return value.map(replace);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        columns.includes(key) && item !== null ? "<varies>" : replace(item),
      ]),
    );
  };
  return replace(changes as unknown as Json) as unknown as T;
}

async function run({ handler, kind, as = "user-ada", path, json, text, ...rest }: ContractCase) {
  await database.reset(SEED);
  for (const sql of rest.sql ?? []) await client.execute(sql);
  await upstream.stub(rest.upstream ?? []);
  prepareHome(rest.home);
  const session = kind === "signed-out" ? {} : await signIn(client, as);
  const before = await database.snapshot();
  const [method] = handler.split(" ");

  const startedAt = Date.now();
  const response = await fetch((baseUrl + path), {
    method,
    redirect: "manual",
    headers: dropNullHeaders({
      ...session,
      ...originHeader(method, baseUrl),
      ...((json !== undefined || text !== undefined) && { "content-type": "application/json" }),
      ...rest.headers,
    }),
    body: json === undefined ? text : JSON.stringify(json),
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  const content = new TextDecoder().decode(bytes);
  if (rest.settled !== undefined) await settle(rest.settled);
  const finishedAt = Date.now();
  const changes = withoutVaryingValues(diff(before, await database.snapshot()), rest.varies ?? []);

  const mask = createMask({ seededIds: SEEDED_IDS, startedAt, finishedAt });
  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("json");
  const isEventStream = contentType.includes("text/event-stream");
  const result = {
    handler,
    kind,
    as: kind === "signed-out" ? null : as,
    request: `${method} ${path}`,
    ...((json ?? text) !== undefined && { requestBody: json ?? text }),
    status: response.status,
    headers: Object.fromEntries(
      HEADERS.flatMap((name) => (response.headers.has(name) ? [[name, response.headers.get(name)]] : [])),
    ),
    body: mask(
      isJson ? JSON.parse(content) : isEventStream ? readEvents(content) : (describeFile(contentType, bytes) ?? content),
      "response",
    ),
    database: mask(
      Object.fromEntries(Object.entries(changes).filter(([table]) => !CACHES.has(table))) as unknown as Json,
      "database",
    ),
  };
  return {
    method,
    changedTables: Object.keys(changes),
    unexpected: (await upstream.takeRequests()).filter(({ expected }) => !expected),
    result: withoutHome(withoutServers(scrub(result as unknown as Json))),
  };
}

describe.each(Object.keys(AREAS))("%s", (area) => {
  it.each(CASES.filter(({ golden: name }) => name.startsWith(`${area}/`)))(
    "$handler: $name",
    async ({ golden: name, ...contractCase }) => {
      const { method, changedTables, unexpected, result } = await run(contractCase);

      expect(unexpected, "requests to other services that the case doesn't expect").toEqual([]);
      if (method === "GET" && contractCase.handler !== SIGN_IN_CALLBACK) {
        const forbidden = changedTables.filter((table) => !Object.hasOwn(getMayChange, table));
        expect(forbidden, "tables a GET must not change").toEqual([]);
      }
      expect(result).toEqual(golden.expected(name, result));
    },
  );
});

describe("the suite itself", () => {
  const names = CASES.map((contractCase) => contractCase.golden);

  it("gives every case its own golden file", () => {
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it("has no golden file without a case", () => {
    expect(golden.leftOver(names)).toEqual([]);
  });

  it("requests the route that each case names", () => {
    expect(CASES.filter(({ handler, path }) => !servesPath(handler, path))).toEqual([]);
  });

  it("names real tables and cases in its checked-in lists", async () => {
    expect(await database.tables()).toEqual(expect.arrayContaining(Object.keys(getMayChange)));
    const listed = intendedDifferences.flatMap(({ cases }): string[] => cases);
    expect(listed.filter((name) => !names.includes(name))).toEqual([]);
  });

  // These prove that the backend under test really uses the fake upstream server.
  describe("on a handler that calls GitHub", () => {
    const labels: ContractCase = {
      handler: "GET /api/github/labels",
      kind: "success",
      name: "probe",
      path: "/api/github/labels?owner=acme&repo=alpha",
    };

    it("answers the backend from the fake upstream server", async () => {
      const { unexpected, result } = await run({
        ...labels,
        upstream: [
          {
            method: "GET",
            url: "https://api.github.com/repos/acme/alpha/labels?per_page=100",
            reply: { json: [{ id: 1, name: "bug", color: "ff0000", description: "Broken" }] },
          },
        ],
      });
      expect(unexpected).toEqual([]);
      expect(result).toMatchObject({ status: 200 });
      expect(JSON.stringify(result)).toContain("bug");
    });

    it("notices a request that the case doesn't expect", async () => {
      const { unexpected } = await run(labels);
      expect(unexpected).toContainEqual(
        expect.objectContaining({ method: "GET", url: expect.stringContaining("https://api.github.com/") }),
      );
    });
  });
});
