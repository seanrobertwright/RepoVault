import { createClient } from "@libsql/client";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { type Stub, upstreamClient } from "./harness/upstream";

// Finding a saved repo's thumbnail: the first image in its README, which is kept in the
// repo's thumbnailUrl so that GitHub is asked only once. That is a GET writing to Repo,
// derived data that get-may-change.json can't allow without allowing the whole table,
// so these steps have no golden files. The cases that only read are in cases/repos.ts.

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

beforeEach(() => database.reset(SEED));

const PATH = "/api/repos/repo-alpha/thumbnail";

async function get(cookie: string) {
  const response = await fetch(urlFor(servers, PATH), { headers: { cookie } });
  return { status: response.status, body: await response.json() };
}

const kept = async () =>
  (await client.execute("SELECT thumbnailUrl FROM Repo WHERE id = 'repo-alpha'")).rows[0].thumbnailUrl;

const readme = (text: string): Stub => ({
  method: "GET",
  url: "https://api.github.com/repos/acme/alpha/readme",
  reply: { json: { name: "README.md", encoding: "base64", content: Buffer.from(text).toString("base64") } },
});

describe("a saved repo's thumbnail", () => {
  it.each([
    ["a Markdown image, at its address on the default branch", "# Alpha\n\n![logo](./docs/logo.png \"Logo\")\n<img src=\"https://example.com/other.png\">", "https://raw.githubusercontent.com/acme/alpha/HEAD/docs/logo.png"],
    ["an HTML image, at its own address", "<p><img alt=\"x\" src='https://example.com/logo.png'></p>", "https://example.com/logo.png"],
  ])("is the first image in the README, %s, and is kept", async (_name, text, url) => {
    const { cookie } = await signIn(client, "user-ada");
    await upstream.stub([readme(text)]);

    expect(await get(cookie)).toEqual({ status: 200, body: { url } });
    expect(await kept()).toBe(url);
    expect((await upstream.takeRequests()).map(({ url: asked }) => asked)).toEqual([
      "https://api.github.com/repos/acme/alpha/readme",
    ]);

    await upstream.stub([]);
    expect(await get(cookie)).toEqual({ status: 200, body: { url } });
    expect(await upstream.takeRequests()).toEqual([]);
  });

  it.each([
    ["a README without an image", readme("# Alpha\n\nNo pictures here.")],
    [
      "no README",
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/alpha/readme",
        reply: { status: 404, json: { message: "Not Found" } },
      } satisfies Stub,
    ],
  ])("is none for a repo with %s, which is kept too", async (_name, stub) => {
    const { cookie } = await signIn(client, "user-ada");
    await upstream.stub([stub]);

    expect(await get(cookie)).toEqual({ status: 200, body: { url: null } });
    expect(await kept()).toBe("none");
    expect(await upstream.takeRequests()).toHaveLength(1);

    await upstream.stub([]);
    expect(await get(cookie)).toEqual({ status: 200, body: { url: null } });
    expect(await upstream.takeRequests()).toEqual([]);
  });
});
