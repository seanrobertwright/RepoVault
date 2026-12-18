// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as repoRoute from "../repos/[id]/route";
import * as reposRoute from "../repos/route";

// The handlers run against a real session and database. Only what Next.js gives
// a running handler is replaced: the request's headers.
const incoming = vi.hoisted(() => {
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const SIGNED_OUT = new Headers({ host: "localhost:6809", "x-forwarded-proto": "http" });
const LAST_WEEK = new Date("2026-11-30T08:00:00.000Z");
const YESTERDAY = new Date("2026-12-07T09:30:00.000Z");

/** Ada's vault is the one under test. Nothing of Bob's may show through it. */
let ada: { userId: string; headers: Headers };
let bob: { userId: string; headers: Headers };

const repo = (userId: string, githubId: number, owner: string, name: string) => ({
  id: `${owner}-${name}`,
  userId,
  githubId,
  owner,
  name,
  fullName: `${owner}/${name}`,
  url: `https://github.com/${owner}/${name}`,
  lastActivityAt: LAST_WEEK,
  updatedAt: LAST_WEEK,
});

beforeAll(async () => {
  await ensureReady();
  ada = await signIn(null);
  bob = await signIn(null);
  await prisma.tag.createMany({
    data: [
      { id: "tag-rust", userId: ada.userId, name: "rust", color: "#ff8800" },
      { id: "tag-cli", userId: ada.userId, name: "cli", color: "#00ffff" },
      { id: "tag-bob", userId: bob.userId, name: "bob's tag", color: "#ff00ff" },
    ],
  });
  await prisma.repo.createMany({
    data: [
      repo(ada.userId, 39000001, "ada", "quiet"),
      {
        ...repo(ada.userId, 39000002, "ada", "busy"),
        description: "A busy fork",
        homepage: "https://busy.example",
        language: "Rust",
        stargazersCount: 7,
        forksCount: 3,
        openIssuesCount: 2,
        isFork: true,
        parentFullName: "upstream/busy",
        behindBy: 4,
        aheadBy: 1,
        forkCheckedAt: LAST_WEEK,
        createdAt: LAST_WEEK,
        updatedAt: YESTERDAY,
        source: "fork",
        topics: "cli,terminal",
        notes: "Read the docs first",
        lastActivityAt: YESTERDAY,
        latestRelease: "v1.2.0",
        latestReleaseAt: LAST_WEEK,
      },
      // In Ada's collection too, because Bob saved it first. The notes are his.
      { ...repo(bob.userId, 39000003, "bob", "shared"), notes: "Only for Bob", source: "fork" },
    ],
  });
  await prisma.collection.createMany({
    data: [
      {
        id: "collection-work",
        userId: ada.userId,
        name: "Work",
        description: "For the day job",
        icon: "W",
        color: "#123456",
        updatedAt: LAST_WEEK,
      },
      {
        id: "collection-later",
        userId: ada.userId,
        name: "Later",
        color: "#00ffff",
        updatedAt: YESTERDAY,
      },
      { id: "collection-bob", userId: bob.userId, name: "Bob's", color: "#ff00ff" },
    ],
  });
  await prisma.repoTag.createMany({
    data: [
      { repoId: "ada-busy", tagId: "tag-rust" },
      { repoId: "bob-shared", tagId: "tag-bob" },
      // The tags API checks both owners, but nothing in the database rules this out.
      { repoId: "ada-busy", tagId: "tag-bob" },
    ],
  });
  await prisma.repoCollection.createMany({
    data: [
      { repoId: "ada-busy", collectionId: "collection-work" },
      { repoId: "bob-shared", collectionId: "collection-bob" },
      // Two users can't each have an entry for one GitHub repo, so these can exist.
      { repoId: "ada-busy", collectionId: "collection-bob" },
      { repoId: "bob-shared", collectionId: "collection-work" },
    ],
  });
});

afterAll(async () => {
  await cleanupUser(ada.userId);
  await cleanupUser(bob.userId);
  vi.unstubAllEnvs();
});

/** What the page endpoint answers to a request with these headers. */
async function load(answer: () => Promise<Response>, headers = ada.headers) {
  incoming.headers = headers;
  const response = await answer();
  return { status: response.status, body: await response.json() };
}

const request = new Request("http://localhost:6809/api/pages");
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

const UNAUTHORIZED = { status: 401, body: { error: "Unauthorized" } };
const NOT_FOUND = { status: 404, body: { error: "Not found" } };

describe("GET /api/pages/repos", () => {
  it("returns the user's own repos, most recent activity first", async () => {
    const { status, body } = await load(reposRoute.GET);

    expect(status).toBe(200);
    expect(body.repos.map(({ fullName }: { fullName: string }) => fullName)).toEqual([
      "ada/busy",
      "ada/quiet",
    ]);
    expect(body.repos[0]).toEqual({
      id: "ada-busy",
      name: "busy",
      owner: "ada",
      fullName: "ada/busy",
      description: "A busy fork",
      language: "Rust",
      stargazersCount: 7,
      forksCount: 3,
      source: "fork",
      isFork: true,
      parentFullName: "upstream/busy",
      behindBy: 4,
      aheadBy: 1,
      forkCheckedAt: "2026-11-30T08:00:00.000Z",
      lastActivityAt: "2026-12-07T09:30:00.000Z",
      latestRelease: "v1.2.0",
      url: "https://github.com/ada/busy",
      tags: [{ id: "tag-rust", name: "rust", color: "#ff8800" }],
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await load(reposRoute.GET, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });
});

describe("GET /api/pages/repos/[id]", () => {
  const getRepo = (id: string) => () => repoRoute.GET(request, withId(id));

  it("returns the repo, and the user's tags and collections to choose from", async () => {
    expect(await load(getRepo("ada-busy"))).toEqual({
      status: 200,
      body: {
        repo: {
          id: "ada-busy",
          name: "busy",
          owner: "ada",
          fullName: "ada/busy",
          description: "A busy fork",
          url: "https://github.com/ada/busy",
          homepage: "https://busy.example",
          language: "Rust",
          stargazersCount: 7,
          forksCount: 3,
          openIssuesCount: 2,
          isArchived: false,
          isFork: true,
          parentFullName: "upstream/busy",
          behindBy: 4,
          source: "fork",
          lastActivityAt: "2026-12-07T09:30:00.000Z",
          latestRelease: "v1.2.0",
          latestReleaseAt: "2026-11-30T08:00:00.000Z",
          notes: "Read the docs first",
          tags: [{ id: "tag-rust", name: "rust", color: "#ff8800" }],
          collections: [{ id: "collection-work", name: "Work", color: "#123456" }],
        },
        availableTags: [
          { id: "tag-cli", name: "cli", color: "#00ffff" },
          { id: "tag-rust", name: "rust", color: "#ff8800" },
        ],
        availableCollections: [
          { id: "collection-later", name: "Later", color: "#00ffff" },
          { id: "collection-work", name: "Work", color: "#123456" },
        ],
      },
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await load(getRepo("ada-busy"), SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers for another user's repo as for a missing one", async () => {
    expect(await load(getRepo("bob-shared"))).toEqual(NOT_FOUND);
    expect(await load(getRepo("missing"))).toEqual(NOT_FOUND);
  });
});
