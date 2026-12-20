import { createClient } from "@libsql/client";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { decryptedByRust } from "./harness/ai-keys";
import { originHeader } from "./harness/browser";
import { connect } from "./harness/database";
import { GITHUB_CLIENT_ID } from "./harness/rust-backend";
import { SEED } from "./harness/seed";
import { SESSION_COOKIE, signIn, STATE_COOKIE } from "./harness/sign-in";
import { type Stub, upstreamClient } from "./harness/upstream";

// Signing in step by step, the way a browser does: the Rust server signs in and keeps
// the session, and a handler that needs it accepts the cookie. No handler is left in
// Next.js to share it with. These steps depend on each other, so they have no golden
// files.

const { baseUrl, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

beforeEach(() => database.reset(SEED));

interface Answer {
  status: number;
  location: string | null;
  cookies: Record<string, string>;
  body: string;
}

/**
 * A route that needs a session. Classifying a repo the user hasn't saved answers 404 once
 * past sign-in, without asking another service.
 */
const SESSION_ROUTE = "/api/classify/repo/acme/not-saved";
/** What SESSION_ROUTE answers a signed-in user. */
const SIGNED_IN = 404;
/** Sends SESSION_ROUTE as the browser with this cookie. */
const askWithSession = (cookie: string) => send(SESSION_ROUTE, cookie, { method: "POST" });

/** Sends a request to the Rust server, as a browser on RepoVault's page. */
async function send(path: string, cookie = "", init: RequestInit = {}): Promise<Answer> {
  const base = baseUrl;
  const response = await fetch(`${base}${path}`, {
    redirect: "manual",
    ...init,
    headers: { cookie, ...originHeader(init.method ?? "GET", base) },
  });
  const cookies = Object.fromEntries(
    response.headers.getSetCookie().map((header) => {
      const [pair] = header.split(";");
      const at = pair.indexOf("=");
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
  return { status: response.status, location: response.headers.get("location"), cookies, body: await response.text() };
}

const tokenOf = async (userId: string) =>
  (await client.execute({ sql: "SELECT access_token FROM Account WHERE userId = ?", args: [userId] })).rows[0]
    ?.access_token ?? null;

const GITHUB_ACCEPTS: Stub[] = [
  {
    method: "POST",
    url: "https://github.com/login/oauth/access_token",
    bodyIncludes: "code=code-1",
    reply: { json: { access_token: "gho_flowNewToken000000000000000000000", token_type: "bearer", scope: "repo" } },
  },
  {
    method: "GET",
    url: "https://api.github.com/user",
    reply: { json: { id: 101, login: "ada", name: "Ada", email: "ada@example.com", avatar_url: null } },
  },
];

/** Starts signing in and returns the state cookie and the state that GitHub gets. */
async function start(returnTo: string) {
  const answer = await send(`/api/auth/signin/github?callbackUrl=${encodeURIComponent(returnTo)}`);
  expect(answer.status).toBe(302);
  const github = new URL(answer.location!);
  expect(github.origin + github.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(github.searchParams.get("client_id")).toBe(GITHUB_CLIENT_ID);
  expect(github.searchParams.get("redirect_uri")).toBe(`${baseUrl}/api/auth/callback/github`);
  expect(github.searchParams.get("code_challenge_method")).toBe("S256");
  expect(github.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  return {
    cookie: `${STATE_COOKIE}=${answer.cookies[STATE_COOKIE]}`,
    state: github.searchParams.get("state")!,
  };
}

describe("signing in with GitHub", () => {
  it("returns to the page asked for, with a session that the handlers accept", async () => {
    const { cookie, state } = await start("/repos?sort=stars");
    await upstream.stub(GITHUB_ACCEPTS);

    const callback = await send(`/api/auth/callback/github?code=code-1&state=${state}`, cookie);
    expect(callback.status).toBe(302);
    expect(callback.location).toBe("/repos?sort=stars");
    expect(callback.cookies[STATE_COOKIE]).toBe("");
    const session = `${SESSION_COOKIE}=${callback.cookies[SESSION_COOKIE]}`;

    // The verifier's match with the challenge is checked in crates/server/tests/sign_in.rs.
    const sent = await upstream.takeRequests();
    expect(sent.map(({ url, expected }) => [url, expected])).toEqual([
      ["https://github.com/login/oauth/access_token", true],
      ["https://api.github.com/user", true],
    ]);
    // Stored encrypted with the master key, never as plain text.
    const stored = String(await tokenOf("user-ada"));
    expect(stored).not.toContain("gho_flowNewToken");
    expect(decryptedByRust(stored)).toBe("gho_flowNewToken000000000000000000000");

    const signedIn = JSON.parse((await send("/api/auth/session", session)).body);
    expect(signedIn).toMatchObject({ user: { id: "user-ada", name: "Ada" }, githubReauthRequired: false });
    expect((await askWithSession(session)).status).toBe(SIGNED_IN);
  });

  it("accepts a code only once", async () => {
    const { cookie, state } = await start("/");
    await upstream.stub(GITHUB_ACCEPTS);
    expect((await send(`/api/auth/callback/github?code=code-1&state=${state}`, cookie)).location).toBe("/");

    await upstream.stub([
      {
        method: "POST",
        url: "https://github.com/login/oauth/access_token",
        reply: { json: { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." } },
      },
    ]);
    const again = await send(`/api/auth/callback/github?code=code-1&state=${state}`, cookie);
    expect(again.location).toBe("/login?error=github_failed");
    expect(again.cookies[SESSION_COOKIE]).toBeUndefined();
    await upstream.takeRequests();
  });

  it("refuses a state that isn't the one this browser was given", async () => {
    const { cookie } = await start("/repos");
    const answer = await send("/api/auth/callback/github?code=code-1&state=forged", cookie);
    expect(answer.location).toBe("/login?error=state_mismatch&callbackUrl=%2Frepos");
    expect(await upstream.takeRequests()).toEqual([]);
  });
});

describe("signing out", () => {
  it("ends the session, so a copy of the cookie stops working", async () => {
    const { cookie } = await signIn(client, "user-ada");
    expect((await askWithSession(cookie)).status).toBe(SIGNED_IN);

    const answer = await send("/api/auth/signout", cookie, { method: "POST" });
    expect(answer.status).toBe(204);
    expect(answer.cookies[SESSION_COOKIE]).toBe("");

    expect((await askWithSession(cookie)).status).toBe(401);
    expect((await send("/api/auth/session", cookie)).body).toBe("null");
  });
});

describe("a GitHub token that GitHub refuses", () => {
  // A handler that asks GitHub with the user's token: the trending page's search for new
  // repos, on the Rust server. github.test.ts checks its answers, so only what happens to
  // the token and the session is checked here.
  const trending = (cookie: string) => send("/api/trending?refresh=true", cookie);
  const githubAnswers = (status: number) =>
    upstream.stub([
      {
        method: "GET",
        url: "https://api.github.com/search/repositories?q=<any>&sort=stars&order=desc&per_page=50",
        reply: { status, json: { message: "Refused" } },
      },
    ]);
  const askedGitHub = async () =>
    expect((await upstream.takeRequests()).map(({ expected }) => expected)).toEqual([true]);

  // Requests that earlier cases sent to other services and didn't read back would show
  // up here.
  beforeEach(async () => {
    await upstream.takeRequests();
  });

  it("is cleared after a 401, which asks the user to sign in with GitHub again", async () => {
    const { cookie } = await signIn(client, "user-ada");
    await githubAnswers(401);

    expect((await trending(cookie)).status).not.toBe(200);
    await askedGitHub();
    expect(await tokenOf("user-ada")).toBeNull();

    // Still signed in, so local data stays available.
    expect((await askWithSession(cookie)).status).toBe(SIGNED_IN);
    expect(JSON.parse((await send("/api/auth/session", cookie)).body)).toMatchObject({
      githubReauthRequired: true,
    });
  });

  it.each([403, 404])("is kept after a %i", async (status) => {
    const { cookie } = await signIn(client, "user-ada");
    await githubAnswers(status);

    await trending(cookie);
    await askedGitHub();
    expect(await tokenOf("user-ada")).toBe("token-ada");
  });
});
