// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn, storeSession } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";

// Runs against the real database, with sessions stored the way the Rust backend
// stores them. Only the headers Next.js gives a running handler are replaced.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const { auth, requireAuthWithToken, forgetGitHubToken } = await import("@/lib/auth");
const { fetchFromGitHub } = await import("@/lib/github-client");

let userIds: string[] = [];

async function signedIn(token: string | null) {
  const user = await signIn(token);
  userIds.push(user.userId);
  incoming.headers = user.headers;
  return user.userId;
}

const storedToken = async (userId: string) =>
  (await prisma.account.findFirst({ where: { userId, provider: "github" } }))?.access_token;

beforeEach(async () => {
  await ensureReady();
  incoming.headers = new Headers();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  for (const id of userIds) await cleanupUser(id);
  userIds = [];
});

describe("auth", () => {
  it("finds the user of the session cookie", async () => {
    const userId = await signedIn("gho_reader");
    const session = await auth();
    expect(session?.user).toEqual({ id: userId, name: "Signed-in user", email: null, image: null });
    expect(session).not.toHaveProperty("accessToken");
  });

  it("finds nobody without the cookie, for another token or for an ended session", async () => {
    const userId = await signedIn("gho_reader");
    const cookie = incoming.headers.get("cookie")!;

    incoming.headers = new Headers({ cookie: "other=1" });
    expect(await auth()).toBeNull();
    incoming.headers = new Headers({ cookie: `${cookie}x` });
    expect(await auth()).toBeNull();
    incoming.headers = new Headers({ cookie: await storeSession(userId, new Date(Date.now() - 1000)) });
    expect(await auth()).toBeNull();
  });

  it("reads the cookie among others", async () => {
    const userId = await signedIn(null);
    const cookie = incoming.headers.get("cookie")!;
    incoming.headers = new Headers({ cookie: `theme=dark; ${cookie}; other=2` });
    expect((await auth())?.user.id).toBe(userId);
  });
});

describe("requireAuthWithToken", () => {
  it("adds the user's GitHub token", async () => {
    await signedIn("gho_reader");
    expect((await requireAuthWithToken()).accessToken).toBe("gho_reader");
  });

  it("asks for GitHub sign-in again without a token, and leaves the session", async () => {
    await signedIn(null);
    const refusal = await requireAuthWithToken().catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(Response);
    expect((refusal as Response).status).toBe(401);
    expect(await (refusal as Response).json()).toEqual({ error: "github_reauth_required" });
    expect(await auth()).not.toBeNull();
  });
});

describe("a GitHub token that GitHub refuses", () => {
  const answer = (status: number) =>
    vi.stubGlobal("fetch", async () => Response.json({ message: "Refused" }, { status }));

  it("is forgotten after a 401, and the user stays signed in", async () => {
    const userId = await signedIn("gho_revoked");
    answer(401);
    const response = await fetchFromGitHub("https://api.github.com/user", {
      headers: { authorization: "token gho_revoked" },
    });
    expect(response.status).toBe(401);
    expect(await storedToken(userId)).toBeNull();
    expect((await auth())?.user.id).toBe(userId);
  });

  it.each([403, 404])("is kept after a %i, which is about one repo", async (status) => {
    const userId = await signedIn("gho_kept");
    answer(status);
    await fetchFromGitHub("https://api.github.com/repos/acme/secret", {
      headers: { authorization: "Bearer gho_kept" },
    });
    expect(await storedToken(userId)).toBe("gho_kept");
  });

  it("is forgotten only where it is stored", async () => {
    const refused = await signedIn("gho_refused");
    const other = await signedIn("gho_other");
    await forgetGitHubToken("gho_refused");
    expect(await storedToken(refused)).toBeNull();
    expect(await storedToken(other)).toBe("gho_other");
  });
});
