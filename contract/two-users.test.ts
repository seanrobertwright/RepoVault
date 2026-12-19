import { createClient } from "@libsql/client";
import { afterAll, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { upstreamClient } from "./harness/upstream";

/**
 * Two users who import the same GitHub repo, each into their own vault. It takes several
 * requests by each of them, so it has no golden file.
 */

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

type User = "user-ada" | "user-bob";

/** Sends a request as `user`, as a browser on RepoVault's page, and reads the JSON answer. */
async function send(user: User, method: string, path: string, json?: object) {
  const url = urlFor(servers, path);
  const response = await fetch(url, {
    method,
    headers: { ...(await signIn(client, user)), origin: new URL(url).origin, "content-type": "application/json" },
    body: json && JSON.stringify(json),
  });
  return { status: response.status, body: await response.json() };
}

it("gives two users who import the same repo their own entries, notes, tags and collections", async () => {
  await database.reset(SEED);
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/user/starred?per_page=100&sort=updated&direction=desc",
      reply: {
        json: [
          {
            id: 2001,
            name: "shared",
            full_name: "acme/shared",
            owner: { login: "acme" },
            html_url: "https://github.com/acme/shared",
            topics: ["cli"],
          },
        ],
      },
    },
  ]);

  for (const user of ["user-ada", "user-bob"] as const) {
    const imported = await send(user, "POST", "/api/import/stars");
    expect(imported).toMatchObject({ status: 200, body: { stats: { created: 1, updated: 0, tagsCreated: 1 } } });
  }
  await upstream.takeRequests();

  const idOf = async (user: User) => {
    const { body } = await send(user, "GET", "/api/repos?search=acme%2Fshared");
    expect(body.repos).toHaveLength(1);
    return body.repos[0].id as string;
  };
  const adas = await idOf("user-ada");
  const bobs = await idOf("user-bob");
  expect(adas).not.toBe(bobs);

  expect((await send("user-ada", "PATCH", `/api/repos/${adas}/notes`, { notes: "Ada's note" })).status).toBe(200);
  expect((await send("user-bob", "PATCH", `/api/repos/${bobs}/notes`, { notes: "Bob's note" })).status).toBe(200);
  const tag = await send("user-ada", "POST", "/api/tags", { name: "favourite" });
  expect((await send("user-ada", "POST", `/api/repos/${adas}/tags`, { tagId: tag.body.id })).status).toBe(201);
  const shelf = await send("user-bob", "POST", "/api/collections", { name: "Shelf" });
  const collected = await send("user-bob", "POST", `/api/repos/${bobs}/collections`, { collectionId: shelf.body.id });
  expect(collected.status).toBe(200);

  const page = async (user: User, id: string) => (await send(user, "GET", `/api/pages/repos/${id}`)).body.repo;
  const names = (items: Array<{ name: string }>) => items.map(({ name }) => name).sort();
  const ada = await page("user-ada", adas);
  const bob = await page("user-bob", bobs);
  expect([ada.notes, names(ada.tags), names(ada.collections)]).toEqual(["Ada's note", ["cli", "favourite"], []]);
  expect([bob.notes, names(bob.tags), names(bob.collections)]).toEqual(["Bob's note", ["cli"], ["Shelf"]]);

  // Each one's tag made from the topic is their own.
  const { rows } = await client.execute("SELECT userId FROM Tag WHERE name = 'cli' ORDER BY userId");
  expect(rows.map(({ userId }) => userId)).toEqual(["user-ada", "user-bob"]);

  // Another user's entry is missing to each of them.
  expect((await send("user-ada", "GET", `/api/pages/repos/${bobs}`)).status).toBe(404);
  expect((await send("user-bob", "PATCH", `/api/repos/${adas}/notes`, { notes: "Mine now" })).status).toBe(404);
});
