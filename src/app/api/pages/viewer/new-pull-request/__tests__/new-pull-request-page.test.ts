// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";

// The handler runs against the real Auth.js, database and GitHub client. Only what
// Next.js gives a running handler and GitHub itself are replaced.
const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const SIGNED_OUT = new Headers({ host: "localhost:6809", "x-forwarded-proto": "http" });

let ada: { userId: string; headers: Headers };

/** What GitHub answers, by path. It knows nothing else. */
let github: Record<string, () => Response> = {};
let githubRequests: { path: string; token: string | null }[] = [];

beforeAll(async () => {
  await ensureReady();
  ada = await signIn("token-ada");
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const { origin, pathname: path } = new URL(input);
    if (origin !== "https://api.github.com") throw new Error(`Unexpected request to ${input}`);
    githubRequests.push({ path, token: new Headers(init?.headers).get("authorization") });
    return Object.hasOwn(github, path)
      ? github[path]()
      : Response.json({ message: "Not Found" }, { status: 404 });
  });
});

beforeEach(() => {
  github = {};
  githubRequests = [];
});

afterAll(async () => {
  await cleanupUser(ada.userId);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function load(params: Record<string, string>, headers = ada.headers) {
  const { GET } = await import("../route");
  incoming.headers = headers;
  const query = new URLSearchParams(params);
  const response = await GET(
    new NextRequest(`http://localhost:6809/api/pages/viewer/new-pull-request?${query}`),
  );
  return { status: response.status, body: await response.json() };
}

const BUSY = { owner: "octo", repo: "busy" };

describe("GET /api/pages/viewer/new-pull-request", () => {
  it("returns the repo's default branch, asked for with the user's token", async () => {
    github["/repos/octo/busy"] = () => Response.json({ name: "busy", default_branch: "trunk" });

    expect(await load(BUSY)).toEqual({ status: 200, body: { defaultBranch: "trunk" } });
    expect(githubRequests).toEqual([{ path: "/repos/octo/busy", token: "token token-ada" }]);
  });

  it("refuses a signed-out request", async () => {
    expect(await load(BUSY, SIGNED_OUT)).toEqual({ status: 401, body: { error: "Unauthorized" } });
    expect(githubRequests).toEqual([]);
  });

  it("answers 404 for a repo GitHub does not have", async () => {
    expect(await load(BUSY)).toEqual({ status: 404, body: { error: "Not found" } });
  });

  it("passes on GitHub's refusal", async () => {
    github["/repos/octo/busy"] = () => Response.json({ message: "Refused" }, { status: 403 });

    expect((await load(BUSY)).status).toBe(403);
  });

  it.each([{}, { owner: "octo" }, { repo: "busy" }, { owner: "octo", repo: "" }])(
    "asks for an owner and a repo when it gets %j",
    async (params) => {
      expect((await load(params as Record<string, string>)).status).toBe(400);
      expect(githubRequests).toEqual([]);
    },
  );

  it.each(["..", ".", "bu sy", "busy/issues"])(
    "answers 404 for the name %j, which no repo can have",
    async (repo) => {
      expect(await load({ owner: "octo", repo })).toEqual({
        status: 404,
        body: { error: "Not found" },
      });
      expect(githubRequests).toEqual([]);
    },
  );
});
