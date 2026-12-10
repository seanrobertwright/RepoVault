// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as branchesRoute from "../branches/route";
import * as commitsRoute from "../commits/route";
import * as fileRoute from "../file/route";
import * as graphRoute from "../graph/route";
import * as overviewRoute from "../overview/route";

// The handlers run against the real Auth.js, database and GitHub client. Only what
// Next.js gives a running handler and GitHub itself are replaced.
const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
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

const base64 = (text: string) => Buffer.from(text).toString("base64");
const refused = (status: number) => () => Response.json({ message: "Refused" }, { status });

const UNAUTHORIZED = { status: 401, body: { error: "Unauthorized" } };
const NOT_FOUND = { status: 404, body: { error: "Not found" } };

const BUSY = { owner: "octo", repo: "busy" };

const GITHUB_REPO = {
  name: "busy",
  description: "A busy repo",
  stargazers_count: 1200,
  forks_count: 34,
  subscribers_count: 5,
  license: { name: "MIT License" },
  pushed_at: "2026-12-07T09:30:00Z",
  topics: ["cli", "terminal"],
  homepage: "https://busy.example",
  html_url: "https://github.com/octo/busy",
  default_branch: "main",
};

describe("GET /api/pages/viewer/overview", () => {
  const overview = (params = BUSY, headers?: Headers) =>
    load(overviewRoute, "overview", params, headers);

  it("returns the repo and its README, asked for with the user's token", async () => {
    github["/repos/octo/busy"] = () => Response.json(GITHUB_REPO);
    github["/repos/octo/busy/readme"] = () =>
      Response.json({ encoding: "base64", content: base64("# Busy\n\nCafé") });

    expect(await overview()).toEqual({
      status: 200,
      body: {
        repo: {
          description: "A busy repo",
          stargazersCount: 1200,
          forksCount: 34,
          watchersCount: 5,
          license: "MIT License",
          pushedAt: "2026-12-07T09:30:00Z",
          topics: ["cli", "terminal"],
          homepage: "https://busy.example",
          url: "https://github.com/octo/busy",
        },
        readme: "# Busy\n\nCafé",
      },
    });
    expect(githubRequests.map(({ token }) => token)).toEqual(["token token-ada", "token token-ada"]);
  });

  it("returns a repo that has no README", async () => {
    github["/repos/octo/busy"] = () => Response.json(GITHUB_REPO);

    expect(await overview()).toMatchObject({ status: 200, body: { readme: null } });
  });

  it("refuses a signed-out request", async () => {
    expect(await overview(BUSY, SIGNED_OUT)).toEqual(UNAUTHORIZED);
    expect(githubRequests).toEqual([]);
  });

  it("answers 404 for a repo GitHub does not have", async () => {
    expect(await overview()).toEqual(NOT_FOUND);
  });

  it("passes on GitHub's refusal", async () => {
    github["/repos/octo/busy"] = refused(403);

    expect((await overview()).status).toBe(403);
  });

  it("asks for an owner and a repo", async () => {
    expect((await overview({ owner: "octo" } as typeof BUSY)).status).toBe(400);
  });

  it.each(["..", ".", "bu sy", "busy/issues"])(
    "answers 404 for the name %j, which no repo can have",
    async (repo) => {
      expect(await overview({ owner: "octo", repo })).toEqual(NOT_FOUND);
      expect(githubRequests).toEqual([]);
    },
  );
});

describe("GET /api/pages/viewer/file", () => {
  const FILE = { ...BUSY, branch: "main", path: "src/app.ts" };
  const file = (params: Record<string, string> = FILE, headers?: Headers) =>
    load(fileRoute, "file", params, headers);

  const GITHUB_FILE = {
    type: "file",
    name: "app.ts",
    path: "src/app.ts",
    size: 18,
    sha: "f1",
    encoding: "base64",
    content: base64("const a = \"é\";\n"),
    download_url: "https://raw.githubusercontent.com/octo/busy/main/src/app.ts",
    html_url: "https://github.com/octo/busy/blob/main/src/app.ts",
  };
  const PAGE = {
    type: "file",
    name: "app.ts",
    size: 18,
    sha: "f1",
    content: "const a = \"é\";\n",
    downloadUrl: "https://raw.githubusercontent.com/octo/busy/main/src/app.ts",
    htmlUrl: "https://github.com/octo/busy/blob/main/src/app.ts",
  };

  it("returns the file and its text", async () => {
    github["/repos/octo/busy/contents/src%2Fapp.ts?ref=main"] = () => Response.json(GITHUB_FILE);

    expect(await file()).toEqual({ status: 200, body: PAGE });
  });

  it("finds a file with special characters, on a branch with a slash", async () => {
    github["/repos/octo/busy/contents/docs%2F100%25%20caf%C3%A9%20%23%3F.md?ref=feature%2F%231"] = () =>
      Response.json(GITHUB_FILE);

    const { status } = await file({ ...BUSY, branch: "feature/#1", path: "docs/100% café #?.md" });

    expect(status).toBe(200);
  });

  it("leaves out the bytes of a file that the page shows as an image or a download", async () => {
    github["/repos/octo/busy/contents/logo.PNG?ref=main"] = () =>
      Response.json({ ...GITHUB_FILE, name: "logo.PNG" });
    // GitHub does not send the content of a large file.
    github["/repos/octo/busy/contents/big.bin?ref=main"] = () =>
      Response.json({ ...GITHUB_FILE, name: "big.bin", encoding: "none", content: "" });

    expect((await file({ ...FILE, path: "logo.PNG" })).body.content).toBeNull();
    expect((await file({ ...FILE, path: "big.bin" })).body.content).toBeNull();
  });

  it("says when the path is a folder", async () => {
    github["/repos/octo/busy/contents/src?ref=main"] = () => Response.json([GITHUB_FILE]);

    expect(await file({ ...FILE, path: "src" })).toEqual({
      status: 200,
      body: { type: "directory" },
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await file(FILE, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers 404 for a repo, branch or file GitHub does not have", async () => {
    expect(await file()).toEqual(NOT_FOUND);
  });

  it("asks for a branch", async () => {
    expect((await file(BUSY)).status).toBe(400);
  });

  it("answers 404 for a path that would leave the repo", async () => {
    expect(await file({ ...FILE, path: ".." })).toEqual(NOT_FOUND);
    expect(await file({ ...FILE, path: "src/../../../.." })).toEqual(NOT_FOUND);
    expect(githubRequests).toEqual([]);
  });
});

describe("GET /api/pages/viewer/branches", () => {
  const branches = (params = BUSY, headers?: Headers) =>
    load(branchesRoute, "branches", params, headers);

  it("returns the branches, the default one first and the others by name", async () => {
    github["/repos/octo/busy"] = () => Response.json(GITHUB_REPO);
    github["/repos/octo/busy/branches?per_page=100"] = () =>
      Response.json([
        { name: "release/2", protected: true },
        { name: "main", protected: true },
        { name: "feature/#1", protected: false },
      ]);

    expect(await branches()).toEqual({
      status: 200,
      body: {
        branches: [
          { name: "main", isDefault: true, isProtected: true },
          { name: "feature/#1", isDefault: false, isProtected: false },
          { name: "release/2", isDefault: false, isProtected: true },
        ],
      },
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await branches(BUSY, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers 404 for a repo GitHub does not have", async () => {
    expect(await branches()).toEqual(NOT_FOUND);
  });
});

describe("GET /api/pages/viewer/commits", () => {
  const commits = (params: Record<string, string> = BUSY, headers?: Headers) =>
    load(commitsRoute, "commits", params, headers);

  const GITHUB_COMMIT = {
    sha: "c0ffee0000000000000000000000000000000000",
    html_url: "https://github.com/octo/busy/commit/c0ffee0000000000000000000000000000000000",
    commit: {
      message: "Fix the parser\n\nIt stopped at the first quote.",
      author: { name: "Octo Owner", date: "2026-12-07T09:30:00Z" },
    },
    author: { avatar_url: "https://avatars.githubusercontent.com/u/1" },
  };

  it("returns the latest commits, also one whose author is not on GitHub", async () => {
    github["/repos/octo/busy/commits?per_page=30"] = () =>
      Response.json([
        GITHUB_COMMIT,
        { ...GITHUB_COMMIT, sha: "beef", commit: { message: "Start", author: null }, author: null },
      ]);

    expect(await commits()).toEqual({
      status: 200,
      body: {
        commits: [
          {
            sha: "c0ffee0000000000000000000000000000000000",
            subject: "Fix the parser",
            authorName: "Octo Owner",
            authorAvatarUrl: "https://avatars.githubusercontent.com/u/1",
            date: "2026-12-07T09:30:00Z",
            url: "https://github.com/octo/busy/commit/c0ffee0000000000000000000000000000000000",
          },
          {
            sha: "beef",
            subject: "Start",
            authorName: null,
            authorAvatarUrl: null,
            date: null,
            url: "https://github.com/octo/busy/commit/c0ffee0000000000000000000000000000000000",
          },
        ],
      },
    });
  });

  it("returns only the commits that changed the file asked for", async () => {
    github["/repos/octo/busy/commits?path=docs%2Fa%20%26%20b.md&per_page=30"] = () =>
      Response.json([GITHUB_COMMIT]);

    const { status, body } = await commits({ ...BUSY, path: "docs/a & b.md" });

    expect(status).toBe(200);
    expect(body.commits).toHaveLength(1);
  });

  it("refuses a signed-out request", async () => {
    expect(await commits(BUSY, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers 404 for a repo GitHub does not have", async () => {
    expect(await commits()).toEqual(NOT_FOUND);
  });
});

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
