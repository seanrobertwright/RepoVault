// @vitest-environment node
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startUpstream, upstreamClient, type Stub } from "../upstream";

const PRELOAD = pathToFileURL(resolve("contract/harness/preload.mjs")).href;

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

/** Runs code the way the backend runs: with the preload, and knowing nothing about the fake. */
async function withPreload(code: string, port = "1") {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--no-deprecation", "--import", PRELOAD, "--input-type=module", "--eval", code],
    { env: { ...process.env, CONTRACT_UPSTREAM_URL: upstream.url, PORT: port } },
  );
  return JSON.parse(stdout);
}

describe("fake upstream server", () => {
  it.each<[string, Stub, string, unknown]>([
    [
      "GitHub REST",
      { method: "GET", url: "https://api.github.com/repos/acme/alpha", reply: { json: { full_name: "acme/alpha" } } },
      `import { Octokit } from "octokit";
       const { data } = await new Octokit({ auth: "t" }).rest.repos.get({ owner: "acme", repo: "alpha" });
       console.log(JSON.stringify(data.full_name));`,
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
      `import { Octokit } from "octokit";
       console.log(JSON.stringify(await new Octokit({ auth: "t" }).graphql("{ viewer { login } }")));`,
      { viewer: { login: "ada" } },
    ],
    [
      "raw downloads",
      { method: "GET", url: "https://raw.githubusercontent.com/acme/alpha/HEAD/README.md", reply: { text: "# Alpha" } },
      `const r = await fetch("https://raw.githubusercontent.com/acme/alpha/HEAD/README.md");
       console.log(JSON.stringify(await r.text()));`,
      "# Alpha",
    ],
    [
      "Anthropic",
      {
        method: "POST",
        url: "https://api.anthropic.com/v1/messages",
        reply: { json: { id: "m", content: [{ type: "text", text: "hi" }] } },
      },
      `import Anthropic from "@anthropic-ai/sdk";
       const m = await new Anthropic({ apiKey: "k" }).messages.create({ model: "m", max_tokens: 1, messages: [] });
       console.log(JSON.stringify(m.content[0].text));`,
      "hi",
    ],
    [
      "an OpenAI-compatible API, streaming",
      {
        method: "POST",
        url: "https://openrouter.ai/api/v1/chat/completions",
        reply: {
          headers: { "content-type": "text/event-stream" },
          text: 'data: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: {"choices":[{"delta":{"content":"b"}}]}\n\ndata: [DONE]\n\n',
        },
      },
      `import OpenAI from "openai";
       const ai = new OpenAI({ apiKey: "k", baseURL: "https://openrouter.ai/api/v1" });
       let text = "";
       for await (const c of await ai.chat.completions.create({ model: "m", messages: [], stream: true })) text += c.choices[0].delta.content;
       console.log(JSON.stringify(text));`,
      "ab",
    ],
    [
      "a local OpenAI-compatible server, through node:http",
      { method: "GET", url: "http://localhost:11434/v1/models", reply: { json: { data: [] } } },
      `import { get } from "node:http";
       get("http://localhost:11434/v1/models", (r) => r.on("data", (d) => console.log(String(d))));`,
      { data: [] },
    ],
    [
      "node:https with separate options",
      { method: "POST", url: "https://api.openai.com/v1/x?a=1", bodyIncludes: "ping", reply: { json: "pong" } },
      `import { request } from "node:https";
       request({ hostname: "api.openai.com", path: "/v1/x?a=1", method: "POST" }, (r) => r.on("data", (d) => console.log(String(d)))).end("ping");`,
      "pong",
    ],
  ])(
    "stands in for %s",
    async (_name, stub, code, expected) => {
      await client.stub([stub]);
      expect(await withPreload(code)).toEqual(expected);
      expect(await client.takeRequests()).toEqual([
        { method: stub.method, url: stub.url, expected: true, body: expect.stringContaining(stub.bodyIncludes ?? "") },
      ]);
    },
    20_000,
  );

  it("matches a stub only when the request has the headers it names", async () => {
    const answer = (who: string): Stub => ({
      method: "POST",
      url: "https://api.anthropic.com/v1/messages",
      headers: { "x-api-key": `key-${who}` },
      reply: { json: who },
    });
    await client.stub([answer("ada"), answer("bob")]);
    const send = (key: string) =>
      `(await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "X-Api-Key": "${key}" } })).json()`;
    expect(
      await withPreload(`console.log(JSON.stringify([await ${send("key-bob")}, await ${send("key-ada")}, await ${send("key-eve")}]));`),
    ).toEqual(["bob", "ada", { message: "The contract case doesn't expect POST https://api.anthropic.com/v1/messages" }]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, true, false]);
  }, 20_000);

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
    expect(
      await withPreload(`const r = await fetch("https://api.github.com/repos/acme/alpha/tarball/main");
        console.log(JSON.stringify([...new Uint8Array(await r.arrayBuffer())]));`),
    ).toEqual([...archive]);
  }, 20_000);

  it("records a request that no stub expects, whatever its host, and answers with an error", async () => {
    await client.stub([{ method: "GET", url: "https://api.github.com/user", reply: { json: {} } }]);
    expect(
      await withPreload(`const a = await fetch("https://api.github.com/user", { method: "DELETE" });
        const b = await fetch(new Request("https://surprise.test/x", { method: "POST", body: "y" }));
        console.log(JSON.stringify([a.status, b.status]));`),
    ).toEqual([422, 422]);
    expect(await client.takeRequests()).toEqual([
      { method: "DELETE", url: "https://api.github.com/user", expected: false, body: "" },
      { method: "POST", url: "https://surprise.test/x", expected: false, body: "y" },
    ]);
    expect(await client.takeRequests()).toEqual([]);
  }, 20_000);

  it("matches any value of a parameter that a stub gives as <any>, and only that parameter", async () => {
    await client.stub([
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/alpha/commits?since=<any>&per_page=100",
        reply: { json: "commits" },
      },
    ]);
    expect(
      await withPreload(`const base = "https://api.github.com/repos/acme/alpha/commits";
        const a = await fetch(base + "?per_page=100&since=2026-01-01T00:00:00.000Z");
        const b = await fetch(base + "?since=2026-01-01T00:00:00.000Z&per_page=50");
        const c = await fetch(base + "?per_page=100");
        console.log(JSON.stringify([a.status, b.status, c.status]));`),
    ).toEqual([200, 422, 422]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, false, false]);
  }, 20_000);

  it("expects exactly the JSON body a stub names, in any key order", async () => {
    await client.stub([
      {
        method: "PUT",
        url: "https://api.github.com/repos/acme/alpha/collaborators/bob",
        body: { permission: "push", note: { a: 1, b: [2] } },
        reply: { status: 204 },
      },
    ]);
    const send = (body: string) =>
      `fetch("https://api.github.com/repos/acme/alpha/collaborators/bob", { method: "PUT", body: ${JSON.stringify(body)} }).then((r) => r.status)`;
    expect(
      await withPreload(`console.log(JSON.stringify(await Promise.all([
        ${send('{"note":{"b":[2],"a":1},"permission":"push"}')},
        ${send('{"permission":"push","note":{"a":1,"b":[2]},"extra":true}')},
        ${send('{"permission":"admin","note":{"a":1,"b":[2]}}')},
        ${send("not json")},
      ])));`),
    ).toEqual([204, 422, 422, 422]);
    expect((await client.takeRequests()).map(({ expected }) => expected)).toEqual([true, false, false, false]);
  }, 20_000);

  it("leaves the backend's requests to itself alone", async () => {
    const self = createServer((_request, response) => response.end('"self"')).listen(0, "127.0.0.1");
    await new Promise((done) => self.once("listening", done));
    const { port } = self.address() as AddressInfo;
    expect(
      await withPreload(
        `console.log(await (await fetch("http://127.0.0.1:${port}/")).text());`,
        String(port),
      ),
    ).toBe("self");
    self.close();
  }, 20_000);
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
