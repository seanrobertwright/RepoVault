// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startUpstream, upstreamClient, type Stub } from "../upstream";

let upstream: Awaited<ReturnType<typeof startUpstream>>;
let client: ReturnType<typeof upstreamClient>;

beforeAll(async () => {
  upstream = await startUpstream();
  client = upstreamClient(upstream.url);
});
afterAll(() => upstream.close());
beforeEach(async () => {
  await client.stub([]);
  await client.takeRequests();
});

/**
 * Sends a request the way the Rust server does with REPOVAULT_TEST_UPSTREAM_URL set: to
 * the fake upstream server, as `<upstream>/<host>/<path>`.
 */
const send = (url: string, init?: RequestInit) => {
  const { host, pathname, search } = new URL(url);
  return fetch(`${upstream.url}/${host}${pathname}${search}`, init);
};

describe("fake upstream server", () => {
  it.each<[string, Stub, () => Promise<unknown>, unknown]>([
    [
      "GitHub REST",
      { method: "GET", url: "https://api.github.com/repos/acme/alpha", reply: { json: { full_name: "acme/alpha" } } },
      async () => (await (await send("https://api.github.com/repos/acme/alpha")).json()).full_name,
      "acme/alpha",
    ],
    [
      "GitHub GraphQL",
      {
        method: "POST",
        url: "https://api.github.com/graphql",
        bodyIncludes: "viewer",
        reply: { json: { data: { viewer: { login: "ada" } } } },
      },
      async () =>
        (await send("https://api.github.com/graphql", { method: "POST", body: '{"query":"{ viewer { login } }"}' })).json(),
      { data: { viewer: { login: "ada" } } },
    ],
    [
      "raw downloads",
      { method: "GET", url: "https://raw.githubusercontent.com/acme/alpha/HEAD/README.md", reply: { text: "# Alpha" } },
      async () => (await send("https://raw.githubusercontent.com/acme/alpha/HEAD/README.md")).text(),
      "# Alpha",
    ],
    [
      "a local OpenAI-compatible server",
      { method: "GET", url: "http://localhost:11434/v1/models", reply: { json: { data: [] } } },
      async () => (await send("http://localhost:11434/v1/models")).json(),
      { data: [] },
    ],
  ])("stands in for %s", async (_name, stub, request, expected) => {
    await client.stub([stub]);
    expect(await request()).toEqual(expected);
    expect(await client.takeRequests()).toEqual([
      { method: stub.method, url: stub.url, expected: true, body: expect.stringContaining(stub.bodyIncludes ?? "") },
    ]);
  });

  it("matches a stub only when the request has the headers it names", async () => {
    const answer = (who: string): Stub => ({
      method: "POST",
      url: "https://api.anthropic.com/v1/messages",
      headers: { "x-api-key": `key-${who}` },
      reply: { json: who },
    });
    await client.stub([answer("ada"), answer("bob")]);
    const ask = async (key: string) =>
      (await send("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "X-Api-Key": key } })).json();
    expect([await ask("key-bob"), await ask("key-ada"), await ask("key-eve")]).toEqual([
      "bob",
      "ada",
      { message: "The contract case doesn't expect POST https://api.anthropic.com/v1/messages" },
    ]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, true, false]);
  });

  it("serves a tarball, following GitHub's redirect to its download server", async () => {
    const archive = Buffer.from([0x1f, 0x8b, 0, 255]);
    await client.stub([
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/alpha/tarball/main",
        reply: { status: 302, headers: { location: "https://codeload.github.com/acme/alpha/legacy.tar.gz/main" } },
      },
      {
        method: "GET",
        url: "https://codeload.github.com/acme/alpha/legacy.tar.gz/main",
        reply: { headers: { "content-type": "application/x-gzip" }, base64: archive.toString("base64") },
      },
    ]);
    const response = await send("https://api.github.com/repos/acme/alpha/tarball/main");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([...archive]);
  });

  it("records a request that no stub expects, whatever its host, and answers with an error", async () => {
    await client.stub([{ method: "GET", url: "https://api.github.com/user", reply: { json: {} } }]);
    const a = await send("https://api.github.com/user", { method: "DELETE" });
    const b = await send("https://surprise.test/x", { method: "POST", body: "y" });
    expect([a.status, b.status]).toEqual([422, 422]);
    expect(await client.takeRequests()).toEqual([
      { method: "DELETE", url: "https://api.github.com/user", expected: false, body: "" },
      { method: "POST", url: "https://surprise.test/x", expected: false, body: "y" },
    ]);
    expect(await client.takeRequests()).toEqual([]);
  });

  it("matches any value of a parameter that a stub gives as <any>, and only that parameter", async () => {
    await client.stub([
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/alpha/commits?since=<any>&per_page=100",
        reply: { json: "commits" },
      },
    ]);
    const base = "https://api.github.com/repos/acme/alpha/commits";
    const statuses = [];
    for (const query of ["?per_page=100&since=2026-01-01T00:00:00.000Z", "?since=2026-01-01T00:00:00.000Z&per_page=50", "?per_page=100"]) {
      statuses.push((await send(base + query)).status);
    }
    expect(statuses).toEqual([200, 422, 422]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, false, false]);
  });

  it("expects exactly the JSON body a stub names, in any key order", async () => {
    await client.stub([
      {
        method: "PUT",
        url: "https://api.github.com/repos/acme/alpha/collaborators/bob",
        body: { permission: "push", note: { a: 1, b: [2] } },
        reply: { status: 204 },
      },
    ]);
    const put = async (body: string) =>
      (await send("https://api.github.com/repos/acme/alpha/collaborators/bob", { method: "PUT", body })).status;
    const statuses = [];
    for (const body of [
      '{"note":{"b":[2],"a":1},"permission":"push"}',
      '{"permission":"push","note":{"a":1,"b":[2]},"extra":true}',
      '{"permission":"admin","note":{"a":1,"b":[2]}}',
      "not json",
    ]) {
      statuses.push(await put(body));
    }
    expect(statuses).toEqual([204, 422, 422, 422]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, false, false, false]);
  });
});

describe("a stub that answers a number of times", () => {
  it("is used up after them, so that the next stub for the same request answers", async () => {
    const url = "https://api.github.com/repos/acme/alpha";
    await client.stub([
      { method: "GET", url, times: 1, reply: { status: 429, json: { message: "slow down" } } },
      { method: "GET", url, reply: { json: { full_name: "acme/alpha" } } },
    ]);
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await fetch(`${upstream.url}/api.github.com/repos/acme/alpha`)).status);
    expect(statuses).toEqual([429, 200, 200]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, true, true]);
  });
});
