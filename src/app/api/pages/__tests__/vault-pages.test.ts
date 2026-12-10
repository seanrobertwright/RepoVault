// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as collectionRoute from "../collections/[id]/route";
import * as collectionsRoute from "../collections/route";
import * as compareRoute from "../compare/route";
import * as projectRoute from "../projects/[id]/route";
import * as projectsRoute from "../projects/route";
import * as repoRoute from "../repos/[id]/route";
import * as reposRoute from "../repos/route";

// The handlers run against the real Auth.js and database. Only what Next.js gives
// a running handler is replaced: the request's headers.
const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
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
      // In Ada's collection and project too, because Bob saved it first. The notes are his.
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
  await prisma.project.createMany({
    data: [
      {
        id: "project-site",
        userId: ada.userId,
        name: "Site",
        description: "The new site",
        sortOrder: 1,
        updatedAt: LAST_WEEK,
      },
      { id: "project-tool", userId: ada.userId, name: "Tool", sortOrder: 2, updatedAt: LAST_WEEK },
      {
        id: "project-pinned",
        userId: ada.userId,
        name: "Pinned",
        isPinned: true,
        sortOrder: 3,
        updatedAt: LAST_WEEK,
      },
      { id: "project-old", userId: ada.userId, name: "Old", isArchived: true },
      { id: "project-bob", userId: bob.userId, name: "Bob's" },
    ],
  });
  await prisma.projectRepo.createMany({
    data: [
      { id: "site-quiet", projectId: "project-site", repoId: "ada-quiet", status: "planned", sortOrder: 1 },
      {
        id: "site-busy",
        projectId: "project-site",
        repoId: "ada-busy",
        status: "using",
        notes: "For the parser",
        sortOrder: 0,
      },
      { id: "tool-busy", projectId: "project-tool", repoId: "ada-busy", status: "using" },
      // The same goes for projects.
      { id: "site-bob", projectId: "project-site", repoId: "bob-shared", status: "using", sortOrder: 2 },
      { id: "bob-busy", projectId: "project-bob", repoId: "ada-busy", status: "using" },
    ],
  });
  await prisma.comparison.createMany({
    data: [
      {
        id: "comparison-older",
        userId: ada.userId,
        title: "busy vs quiet",
        // From before the API checked IDs. It names a repo of Bob's, and one that was never saved.
        repoIds: JSON.stringify(["ada-busy", "bob-shared", "github:octo/new"]),
        createdAt: LAST_WEEK,
      },
      {
        id: "comparison-newer",
        userId: ada.userId,
        title: "quiet vs busy",
        repoIds: JSON.stringify(["ada-quiet", "ada-busy"]),
        createdAt: YESTERDAY,
      },
      {
        id: "comparison-bob",
        userId: bob.userId,
        repoIds: JSON.stringify(["bob-shared", "ada-busy"]),
      },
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

describe("GET /api/pages/collections", () => {
  it("returns the user's own collections, last updated first, with repo counts", async () => {
    expect(await load(collectionsRoute.GET)).toEqual({
      status: 200,
      body: {
        initialCollections: [
          {
            id: "collection-later",
            name: "Later",
            description: null,
            icon: null,
            color: "#00ffff",
            repoCount: 0,
          },
          {
            id: "collection-work",
            name: "Work",
            description: "For the day job",
            icon: "W",
            color: "#123456",
            repoCount: 2,
          },
        ],
      },
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await load(collectionsRoute.GET, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });
});

describe("GET /api/pages/collections/[id]", () => {
  const getCollection = (id: string) => () => collectionRoute.GET(request, withId(id));

  it("returns the collection, with only the public details of another user's repo", async () => {
    expect(await load(getCollection("collection-work"))).toEqual({
      status: 200,
      body: {
        collectionId: "collection-work",
        collection: {
          name: "Work",
          description: "For the day job",
          color: "#123456",
          icon: "W",
          repoCount: 2,
          updatedAt: "2026-11-30T08:00:00.000Z",
        },
        repos: [
          {
            id: "ada-busy",
            viewerId: "ada-busy",
            name: "busy",
            owner: "ada",
            fullName: "ada/busy",
            description: "A busy fork",
            language: "Rust",
            stargazersCount: 7,
            forksCount: 3,
            source: "fork",
            lastActivityAt: "2026-12-07T09:30:00.000Z",
            latestRelease: "v1.2.0",
            url: "https://github.com/ada/busy",
            topics: "cli,terminal",
            tags: [{ id: "tag-rust", name: "rust", color: "#ff8800" }],
          },
          {
            id: "bob-shared",
            viewerId: "github:bob/shared",
            name: "shared",
            owner: "bob",
            fullName: "bob/shared",
            description: null,
            language: null,
            stargazersCount: 0,
            forksCount: 0,
            source: "manual",
            lastActivityAt: "2026-11-30T08:00:00.000Z",
            latestRelease: null,
            url: "https://github.com/bob/shared",
            topics: null,
            tags: [],
          },
        ],
      },
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await load(getCollection("collection-work"), SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers for another user's collection as for a missing one", async () => {
    expect(await load(getCollection("collection-bob"))).toEqual(NOT_FOUND);
    expect(await load(getCollection("missing"))).toEqual(NOT_FOUND);
  });
});

describe("GET /api/pages/projects", () => {
  it("returns the user's current projects, pinned first, with the first repos of each", async () => {
    const { status, body } = await load(projectsRoute.GET);

    expect(status).toBe(200);
    expect(body.initialProjects.map(({ name }: { name: string }) => name)).toEqual([
      "Pinned",
      "Site",
      "Tool",
    ]);
    expect(body.initialProjects[1]).toEqual({
      id: "project-site",
      name: "Site",
      description: "The new site",
      isPinned: false,
      isArchived: false,
      repoCount: 3,
      previewRepos: [
        { name: "busy", language: "Rust", fullName: "ada/busy" },
        { name: "quiet", language: null, fullName: "ada/quiet" },
        { name: "shared", language: null, fullName: "bob/shared" },
      ],
      updatedAt: "2026-11-30T08:00:00.000Z",
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await load(projectsRoute.GET, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });
});

describe("GET /api/pages/projects/[id]", () => {
  const getProject = (id: string) => () => projectRoute.GET(request, withId(id));

  it("returns the project, its repos in order, and how many other projects each is in", async () => {
    expect(await load(getProject("project-site"))).toEqual({
      status: 200,
      body: {
        project: {
          id: "project-site",
          name: "Site",
          description: "The new site",
          repoCount: 3,
          updatedAt: "2026-11-30T08:00:00.000Z",
          isArchived: false,
        },
        projectRepos: [
          {
            id: "site-busy",
            repoId: "ada-busy",
            status: "using",
            notes: "For the parser",
            sortOrder: 0,
            repo: {
              id: "ada-busy",
              viewerId: "ada-busy",
              fullName: "ada/busy",
              name: "busy",
              owner: "ada",
              description: "A busy fork",
              language: "Rust",
              stargazersCount: 7,
              url: "https://github.com/ada/busy",
              topics: "cli,terminal",
            },
          },
          {
            id: "site-quiet",
            repoId: "ada-quiet",
            status: "planned",
            notes: null,
            sortOrder: 1,
            repo: {
              id: "ada-quiet",
              viewerId: "ada-quiet",
              fullName: "ada/quiet",
              name: "quiet",
              owner: "ada",
              description: null,
              language: null,
              stargazersCount: 0,
              url: "https://github.com/ada/quiet",
              topics: null,
            },
          },
          {
            id: "site-bob",
            repoId: "bob-shared",
            status: "using",
            notes: null,
            sortOrder: 2,
            repo: {
              id: "bob-shared",
              viewerId: "github:bob/shared",
              fullName: "bob/shared",
              name: "shared",
              owner: "bob",
              description: null,
              language: null,
              stargazersCount: 0,
              url: "https://github.com/bob/shared",
              topics: null,
            },
          },
        ],
        projectCounts: { "ada-busy": 1, "ada-quiet": 0, "bob-shared": 0 },
      },
    });
  });

  it("refuses a signed-out request", async () => {
    expect(await load(getProject("project-site"), SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });

  it("answers for another user's project as for a missing one", async () => {
    expect(await load(getProject("project-bob"))).toEqual(NOT_FOUND);
    expect(await load(getProject("missing"))).toEqual(NOT_FOUND);
  });
});

describe("GET /api/pages/compare", () => {
  it("returns the user's repos, most stars first, and their saved comparisons", async () => {
    const { status, body } = await load(compareRoute.GET);

    expect(status).toBe(200);
    expect(body.allRepos.map(({ fullName }: { fullName: string }) => fullName)).toEqual([
      "ada/busy",
      "ada/quiet",
    ]);
    expect(body.allRepos[0]).toEqual({
      id: "ada-busy",
      name: "busy",
      owner: "ada",
      fullName: "ada/busy",
      description: "A busy fork",
      language: "Rust",
      stargazersCount: 7,
      forksCount: 3,
      openIssuesCount: 2,
      isArchived: false,
      isFork: true,
      source: "fork",
      url: "https://github.com/ada/busy",
      homepage: "https://busy.example",
      lastActivityAt: "2026-12-07T09:30:00.000Z",
      latestRelease: "v1.2.0",
      latestReleaseAt: "2026-11-30T08:00:00.000Z",
      createdAt: "2026-11-30T08:00:00.000Z",
    });
    expect(body.dataAsOf).toBe("2026-12-07T09:30:00.000Z");
    expect(body.savedComparisons).toEqual([
      {
        id: "comparison-newer",
        title: "quiet vs busy",
        repoIds: ["ada-quiet", "ada-busy"],
        repos: expect.arrayContaining([
          { id: "ada-quiet", name: "quiet", owner: "ada", fullName: "ada/quiet" },
          { id: "ada-busy", name: "busy", owner: "ada", fullName: "ada/busy" },
        ]),
        createdAt: "2026-12-07T09:30:00.000Z",
      },
      {
        id: "comparison-older",
        title: "busy vs quiet",
        repoIds: ["ada-busy", "bob-shared", "github:octo/new"],
        repos: expect.arrayContaining([
          { id: "ada-busy", name: "busy", owner: "ada", fullName: "ada/busy" },
          { id: "bob-shared", name: "shared", owner: "bob", fullName: "bob/shared" },
        ]),
        createdAt: "2026-11-30T08:00:00.000Z",
      },
    ]);
  });

  it("refuses a signed-out request", async () => {
    expect(await load(compareRoute.GET, SIGNED_OUT)).toEqual(UNAUTHORIZED);
  });
});
