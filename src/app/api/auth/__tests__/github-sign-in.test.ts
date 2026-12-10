// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { prisma } from "@/lib/prisma";

// Signs in through the real Auth.js endpoints and database. GitHub is replaced at
// the network edge.

const ORIGIN = "http://localhost:6809";
const GITHUB_ISSUER = "https://github.com/login/oauth";
const GITHUB_ID = "95000001";
const PROFILE = {
  id: Number(GITHUB_ID),
  login: "octo-owner",
  name: "Octo Owner",
  email: "octo-owner@test.local",
  avatar_url: "https://avatars.githubusercontent.com/u/95000001",
};

async function fakeGitHub(input: string | URL | Request) {
  const url = input instanceof Request ? input.url : String(input);
  switch (url) {
    case "https://github.com/login/oauth/access_token":
      return Response.json({
        access_token: "gho_new",
        token_type: "bearer",
        scope: "read:user,repo",
      });
    case "https://api.github.com/user":
      return Response.json(PROFILE);
    default:
      throw new Error(`Unexpected request to ${url}`);
  }
}

/** A browser that keeps cookies between calls to the sign-in endpoints. */
async function openBrowser(cookies: Record<string, string> = {}) {
  const { GET, POST } = await import("../[...nextauth]/route");
  const jar = new Map(Object.entries(cookies));
  return async (path: string, form?: Record<string, string>) => {
    const request = new NextRequest(`${ORIGIN}/api/auth/${path}`, {
      method: form ? "POST" : "GET",
      headers: { cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") },
      body: form && new URLSearchParams(form),
    });
    const response = await (form ? POST : GET)(request);
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const at = pair.indexOf("=");
      jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  };
}

type Browser = Awaited<ReturnType<typeof openBrowser>>;

async function startSignIn(browser: Browser) {
  const { csrfToken } = await (await browser("csrf")).json();
  const response = await browser("signin/github", { csrfToken, callbackUrl: `${ORIGIN}/repos` });
  return new URL(response.headers.get("location")!);
}

/** GitHub sends the browser back with a code, its issuer and our state, if any. */
function returnFromGitHub(browser: Browser, authorize: URL, issuer: string) {
  const query = new URLSearchParams({ code: "code-from-github", iss: issuer });
  const state = authorize.searchParams.get("state");
  if (state) query.set("state", state);
  return browser(`callback/github?${query}`);
}

/** What an installation already holds for someone who has signed in before. */
function createLinkedUser() {
  return prisma.user.create({
    data: {
      name: PROFILE.name,
      email: PROFILE.email,
      image: PROFILE.avatar_url,
      githubId: GITHUB_ID,
      accounts: {
        create: {
          type: "oauth",
          provider: "github",
          providerAccountId: GITHUB_ID,
          access_token: "gho_old",
        },
      },
      sessions: {
        create: {
          sessionToken: "existing-session",
          expires: new Date("2999-01-01T00:00:00.000Z"),
        },
      },
    },
  });
}

describe("GitHub sign-in", () => {
  let userId: string;

  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv("AUTH_SECRET", "test-auth-secret");
    vi.stubEnv("AUTH_URL", undefined);
    vi.stubEnv("NEXTAUTH_URL", undefined);
    vi.stubEnv("AUTH_ALLOWED_GITHUB_LOGINS", undefined);
    vi.stubEnv("GITHUB_ID", "client-id");
    vi.stubEnv("GITHUB_SECRET", "client-secret");
    vi.stubGlobal("fetch", fakeGitHub);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await ensureReady();
    userId = (await createLinkedUser()).id;
  });

  afterEach(async () => {
    await cleanupUser(userId);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends the browser to GitHub with the callback path and scopes", async () => {
    const authorize = await startSignIn(await openBrowser());

    expect(authorize.origin + authorize.pathname).toBe(
      "https://github.com/login/oauth/authorize",
    );
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
      client_id: "client-id",
      redirect_uri: `${ORIGIN}/api/auth/callback/github`,
      scope: "read:user user:follow repo read:discussion read:org workflow",
      prompt: "consent",
    });
  });

  it("signs an existing user in to the same account and stores the new token", async () => {
    const browser = await openBrowser();
    const callback = await returnFromGitHub(browser, await startSignIn(browser), GITHUB_ISSUER);

    expect(callback.headers.get("location")).toBe(`${ORIGIN}/repos`);
    const session = await (await browser("session")).json();
    expect(session.user.id).toBe(userId);
    const accounts = await prisma.account.findMany({
      where: { provider: "github", providerAccountId: GITHUB_ID },
    });
    expect(accounts).toMatchObject([{ userId, access_token: "gho_new" }]);
  });

  it("refuses a callback from another issuer", async () => {
    const browser = await openBrowser();
    const callback = await returnFromGitHub(
      browser,
      await startSignIn(browser),
      "https://authjs.dev",
    );

    expect(callback.headers.get("location")).toContain("error=");
    expect(await (await browser("session")).json()).toBeNull();
  });

  // The whole stored session is returned, because the session callback in
  // src/lib/auth.ts passes it through. This records that payload as it is.
  it("accepts a session that is already stored and returns the same fields", async () => {
    const browser = await openBrowser({ "authjs.session-token": "existing-session" });

    expect(await (await browser("session")).json()).toEqual({
      id: expect.any(String),
      sessionToken: "existing-session",
      userId,
      expires: "2999-01-01T00:00:00.000Z",
      user: {
        id: userId,
        name: PROFILE.name,
        email: PROFILE.email,
        emailVerified: null,
        image: PROFILE.avatar_url,
        githubId: GITHUB_ID,
      },
    });
  });

  it("ends the session on sign-out", async () => {
    const browser = await openBrowser({ "authjs.session-token": "existing-session" });
    const { csrfToken } = await (await browser("csrf")).json();
    await browser("signout", { csrfToken });

    expect(await (await browser("session")).json()).toBeNull();
    expect(
      await prisma.session.findUnique({ where: { sessionToken: "existing-session" } }),
    ).toBeNull();
  });
});
