import { createClient } from "@libsql/client";
import _sodium from "libsodium-wrappers";
import { afterAll, beforeEach, expect, inject, it } from "vitest";
import { ownerOf, urlFor } from "./harness/backends";
import { originHeader } from "./harness/browser";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { upstreamClient } from "./harness/upstream";

// GitHub opens a secret's value with libsodium's crypto_box_seal_open, using the private
// half of the repo's key. This test holds that private half, so it can open what the
// backend sent. The sealed value differs on every request, so it has no golden file.

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

beforeEach(() => database.reset(SEED));

it("seals a secret's value so that libsodium opens it with the repo's key", async () => {
  await _sodium.ready;
  const sodium = _sodium;
  const keys = sodium.crypto_box_keypair();
  const KEY_ID = "568250167242549743";
  const secretUrl = "https://api.github.com/repos/acme/gadget/actions/secrets/DEPLOY_KEY";
  await upstream.stub([
    {
      method: "GET",
      url: "https://api.github.com/repos/acme/gadget/actions/secrets/public-key",
      reply: { json: { key_id: KEY_ID, key: sodium.to_base64(keys.publicKey, sodium.base64_variants.ORIGINAL) } },
    },
    { method: "PUT", url: secretUrl, reply: { status: 201, json: {} } },
  ]);
  const { cookie } = await signIn(client, "user-ada");
  const path = "/api/github/actions/secrets";
  const value = "hunter2 ✓, with more than one block of text in it";

  const response = await fetch(urlFor(servers, path), {
    method: "PUT",
    headers: { cookie, "content-type": "application/json", ...originHeader("PUT", servers[ownerOf(path)]) },
    body: JSON.stringify({ owner: "acme", repo: "gadget", name: "DEPLOY_KEY", value }),
  });
  expect(response.status).toBe(200);

  const sent = (await upstream.takeRequests()).find((request) => request.url === secretUrl);
  const body = JSON.parse(sent?.body ?? "{}") as { encrypted_value: string; key_id: string };
  expect(body.key_id).toBe(KEY_ID);
  const opened = sodium.crypto_box_seal_open(
    sodium.from_base64(body.encrypted_value, sodium.base64_variants.ORIGINAL),
    keys.publicKey,
    keys.privateKey,
  );
  expect(sodium.to_string(opened)).toBe(value);
});
