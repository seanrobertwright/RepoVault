import { createClient } from "@libsql/client";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { AI_KEYS } from "./harness/ai-keys";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { upstreamClient } from "./harness/upstream";
import { ADAS_PROVIDER, anthropic, BOBS_SERVER, search } from "./cases/trending";

// The trending page keeps each user's answer for five minutes, as the Next.js version did.
// What a request gets depends on what earlier ones left in the server's memory, so these
// steps have no golden files. The five minutes themselves can't pass in a test over HTTP;
// crates/core/src/trending.rs tests when a kept answer ends. How many of the user's repos
// the AI is shown is here too, because a golden file would hold hundreds of rows.

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

beforeEach(async () => {
  await database.reset(SEED);
  await upstream.takeRequests();
});

/** Limits that no golden case asks for, so no case has left an answer for them. */
const PATH = "/api/trending?window=week&limit=15&recommendedLimit=15";

async function get(path: string, cookie: string) {
  const response = await fetch(urlFor(servers, path), { headers: { cookie } });
  return { status: response.status, body: await response.json() };
}

/** Which services a request asked: GitHub's search, or an AI provider. */
const asked = async () =>
  (await upstream.takeRequests()).map(({ url }) => (url.includes("/search/repositories") ? "search" : "ai"));

describe("the trending page's answer", () => {
  it("is kept for the user who asked, until they refresh it", async () => {
    const ada = (await signIn(client, "user-ada")).cookie;
    const bob = (await signIn(client, "user-bob")).cookie;
    await upstream.stub([search({}), ...ADAS_PROVIDER, anthropic(AI_KEYS.shared), BOBS_SERVER]);

    const first = await get(`${PATH}&sort=personalized`, ada);
    expect(first.status).toBe(200);
    expect(first.body.meta.cachedAt).toBeUndefined();
    expect(await asked()).toEqual(["search", "ai"]);

    // The same request again is answered from memory, with the sort it asks for.
    const again = await get(`${PATH}&sort=trending`, ada);
    expect(await asked()).toEqual([]);
    expect(again.body.forYou).toEqual(first.body.forYou);
    expect(again.body.explore).toEqual(first.body.explore);
    expect(again.body.filters).toEqual({ ...first.body.filters, sort: "trending" });
    expect(again.body.meta.refreshedAt).toBe(first.body.meta.refreshedAt);
    expect(typeof again.body.meta.cachedAt).toBe("string");

    // Another user asking for the same is ranked for them.
    const bobs = await get(`${PATH}&sort=personalized`, bob);
    expect(bobs.status).toBe(200);
    expect(bobs.body.meta.cachedAt).toBeUndefined();
    expect(await asked()).toEqual(["search", "ai"]);

    // Refreshing asks GitHub and the AI again.
    const refreshed = await get(`${PATH}&sort=personalized&refresh=true`, ada);
    expect(refreshed.body.meta.cachedAt).toBeUndefined();
    expect(await asked()).toEqual(["search", "ai"]);
  });

  it("shows the AI at most the 200 repos the user saved last", async () => {
    // Ada saved acme/alpha and acme/beta first (see harness/seed.ts), then 201 more.
    await client.execute(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 201)
      INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, updatedAt)
      SELECT 'bulk-' || i, 900000 + i, 'bulk/repo-' || i, 'repo-' || i, 'bulk',
             'https://github.com/bulk/repo-' || i, 'user-ada',
             '2026-01-01T09:00:00.000+00:00', '2026-01-01T09:00:00.000+00:00'
      FROM n`);
    const ada = (await signIn(client, "user-ada")).cookie;
    await upstream.stub([search({}), ...ADAS_PROVIDER]);

    expect((await get("/api/trending?window=week&refresh=true&limit=5&recommendedLimit=5", ada)).status).toBe(200);
    const prompt = (await upstream.takeRequests()).find(({ url }) => url.includes("anthropic"))?.body ?? "";
    expect(prompt).toContain(String.raw`\"bulk/repo-201\"`);
    expect(prompt).toContain(String.raw`\"bulk/repo-2\"`);
    expect(prompt).not.toContain(String.raw`\"bulk/repo-1\"`);
    expect(prompt).not.toContain("acme/alpha");
  });

  it("isn't kept while GitHub's search rate limit stops it", async () => {
    const ada = (await signIn(client, "user-ada")).cookie;
    const limited = search(
      { perPage: 50 },
      {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000" },
        json: { message: "API rate limit exceeded for user ID 101." },
      },
    );
    const path = "/api/trending?window=month&limit=20&recommendedLimit=20";
    await upstream.stub([{ ...limited, url: search({ days: 30 }).url }]);
    expect((await get(path, ada)).body).toEqual({ rateLimited: true, resetAt: 1700000000 });
    await upstream.takeRequests();

    await upstream.stub([search({ days: 30 }), ...ADAS_PROVIDER]);
    const after = await get(path, ada);
    expect(after.body.rateLimited).toBeUndefined();
    expect(after.body.forYou.length).toBeGreaterThan(0);
  });
});
