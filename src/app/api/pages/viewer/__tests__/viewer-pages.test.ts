// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as graphRoute from "../graph/route";

// The handlers run against a real session, database and GitHub client. Only what
// Next.js gives a running handler and GitHub itself are replaced.
const incoming = vi.hoisted(() => {
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const SIGNED_OUT = new Headers({ host: "localhost:6809", "x-forwarded-proto": "http" });

let ada: { userId: string; headers: Headers };

/** What GitHub answers, by path with its query. It knows nothing else. */
let github: Record<string, () => Response> = {};
let githubRequests: { path: string; token: string | null }[] = [];

beforeAll(async () => {
  await ensureReady();
  ada = await signIn("token-ada");
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const path = url.pathname + url.search;
    githubRequests.push({ path, token: new Headers(init?.headers).get("authorization") });
    if (url.origin !== "https://api.github.com") throw new Error(`Unexpected request to ${url}`);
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

type Route = { GET: (request: NextRequest) => Promise<Response> };

/** What the page endpoint answers to a request with these parameters. */
async function load(
  route: Route,
  page: string,
  params: Record<string, string>,
  headers = ada.headers,
) {
  incoming.headers = headers;
  const response = await route.GET(
    new NextRequest(`http://localhost:6809/api/pages/viewer/${page}?${new URLSearchParams(params)}`),
  );
  return { status: response.status, body: await response.json() };
}

const UNAUTHORIZED = { status: 401, body: { error: "Unauthorized" } };
const NOT_FOUND = { status: 404, body: { error: "Not found" } };

const BUSY = { owner: "octo", repo: "busy" };

describe("GET /api/pages/viewer/graph", () => {
  let bob: { userId: string; headers: Headers };

  const graph = (params: Record<string, string> = BUSY, headers?: Headers) =>
    load(graphRoute, "graph", params, headers);

  beforeAll(async () => {
    // Bob never connected GitHub, which the graph does not need.
    bob = await signIn(null);
    const author = { authorName: "Ada", authorEmail: "ada@example.com" };
    const committer = { committerName: "Ada", committerEmail: "ada@example.com" };
    const at = (hour: number) => new Date(Date.UTC(2026, 11, 7, hour));
    const { id: repoId } = await prisma.repo.create({
      data: {
        userId: bob.userId,
        githubId: 41000001,
        owner: "octo",
        name: "busy",
        fullName: "octo/busy",
        url: "https://github.com/octo/busy",
        commits: {
          create: [
            { sha: "a1", ...author, ...committer, authoredAt: at(8), committedAt: at(8), message: "Start" },
            { sha: "b2", ...author, ...committer, authoredAt: at(9), committedAt: at(9), message: "Go on\n\nMore" },
          ],
        },
        branches: { create: { name: "feature/#1", headSha: "b2", isDefault: true } },
      },
    });
    await prisma.commitParent.create({
      data: { repoId, childSha: "b2", parentSha: "a1", parentIndex: 0 },
    });
  });

  afterAll(() => cleanupUser(bob.userId));

  it("returns the saved repo's commits with their place in the graph", async () => {
    const { status, body } = await graph(BUSY, bob.headers);

    expect(status).toBe(200);
    expect(body).toMatchObject({
      positions: expect.arrayContaining([
        { sha: "a1", laneIdx: 0, row: expect.any(Number), unreachable: false },
        { sha: "b2", laneIdx: 0, row: expect.any(Number), unreachable: false },
      ]),
      edges: [{ childSha: "b2", parentSha: "a1", parentIndex: 0, fromLane: 0, toLane: 0 }],
      laneCount: 1,
      defaultBranchHeadSha: "b2",
      branches: [{ name: "feature/#1", headSha: "b2", isDefault: true }],
      tags: [],
      lastSyncedAt: null,
      aiExplanationsEnabled: false,
    });
    expect(githubRequests).toEqual([]);
  });

  it("refuses a signed-out request", async () => {
    expect(await graph(BUSY, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers for another user's repo as for one that is not saved", async () => {
    expect(await graph(BUSY, ada.headers)).toEqual(NOT_FOUND);
    expect(await graph({ owner: "octo", repo: "missing" }, bob.headers)).toEqual(NOT_FOUND);
  });

  it("asks for an owner and a repo", async () => {
    expect(await graph({ owner: "octo", repo: "" }, bob.headers)).toEqual({
      status: 400,
      body: { error: "Missing repo" },
    });
    expect((await graph({}, SIGNED_OUT)).status).toBe(401);
  });
});
