import { createClient } from "@libsql/client";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { type Stub, upstreamClient } from "./harness/upstream";

// GitHub answers are cached for five minutes, for the user who asked. These steps depend
// on what the server holds from the step before, so they have no golden files.

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

beforeEach(() => database.reset(SEED));

async function get(path: string, cookie: string) {
  const response = await fetch(urlFor(servers, path), { headers: { cookie } });
  return { status: response.status, body: await response.json() };
}

/** GitHub's answer to every request for the private repo's branches, whoever asks. */
const branchesAnswer = (reply: Stub["reply"]): Stub[] => [
  { method: "GET", url: "https://api.github.com/repos/acme/private-cache/branches?per_page=100", reply },
];

describe("a GitHub answer cached for one user", () => {
  const path = "/api/github/branches?owner=acme&repo=private-cache";

  it("is never shown to another user, who gets GitHub's own refusal", async () => {
    const ada = (await signIn(client, "user-ada")).cookie;
    const bob = (await signIn(client, "user-bob")).cookie;

    await upstream.stub(branchesAnswer({ json: [{ name: "secret-plans", protected: false }] }));
    const first = await get(path, ada);
    expect(first.status).toBe(200);
    expect(first.body.items).toEqual([{ name: "secret-plans", protected: false }]);

    // Bob may not see the repo.
    await upstream.stub(branchesAnswer({ status: 404, json: { message: "Not Found" } }));
    expect(await get(path, bob)).toEqual({ status: 404, body: { error: "Repository not found", items: [] } });
    expect((await upstream.takeRequests()).map(({ url }) => url)).toEqual([
      "https://api.github.com/repos/acme/private-cache/branches?per_page=100",
      "https://api.github.com/repos/acme/private-cache/branches?per_page=100",
    ]);

    // Ada's answer is still cached for her, so GitHub isn't asked again.
    const again = await get(path, ada);
    expect(again.body.items).toEqual([{ name: "secret-plans", protected: false }]);
    expect(await upstream.takeRequests()).toEqual([]);
  });
});
