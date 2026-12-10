// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady, seedRepo } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as collectionRoute from "../collections/[id]/route";
import * as collectionsRoute from "../collections/route";
import * as exportRoute from "../projects/[id]/export/route";
import * as projectRoute from "../projects/[id]/route";
import * as projectsRoute from "../projects/route";
import * as repoCollectionsRoute from "../repos/[id]/collections/route";
import * as reposRoute from "../repos/route";
import * as tagsRoute from "../tags/route";

const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

// Not every handler that links a repo to a collection or project checks the owner of
// both, so the database can link one user's items to another's. Reading must not show them.
describe("reading a vault that is linked to another user's items", () => {
  let userId: string;
  let repoId: string;
  let other: { userId: string; repoId: string };
  let mine: { collection: string; project: string; tag: string };
  let theirs: { collection: string; project: string; tag: string };

  const createItems = async (owner: string) => {
    const [collection, project, tag] = await Promise.all([
      prisma.collection.create({ data: { userId: owner, name: "Work" } }),
      prisma.project.create({ data: { userId: owner, name: "Site" } }),
      prisma.tag.create({ data: { userId: owner, name: "rust" } }),
    ]);
    return { collection: collection.id, project: project.id, tag: tag.id };
  };

  beforeAll(async () => {
    await ensureReady();
    const user = await signIn(null);
    userId = user.userId;
    incoming.headers = user.headers;
    other = await seedRepo("vault-other");
    ({ id: repoId } = await prisma.repo.create({
      data: {
        userId,
        githubId: Math.floor(Math.random() * 2_000_000_000),
        owner: "ada",
        name: "busy",
        fullName: "ada/busy",
        url: "https://github.com/ada/busy",
      },
    }));
    mine = await createItems(userId);
    theirs = await createItems(other.userId);

    const pairs = [mine, theirs].flatMap((items) =>
      [repoId, other.repoId].map((repo) => ({ items, repo })),
    );
    await prisma.repoCollection.createMany({
      data: pairs.map(({ items, repo }) => ({ repoId: repo, collectionId: items.collection })),
    });
    await prisma.repoTag.createMany({
      data: pairs.map(({ items, repo }) => ({ repoId: repo, tagId: items.tag })),
    });
    await prisma.projectRepo.createMany({
      data: pairs.map(({ items, repo }) => ({
        repoId: repo,
        projectId: items.project,
        status: "using",
      })),
    });
  });

  afterAll(async () => {
    await cleanupUser(userId);
    await cleanupUser(other.userId);
    vi.unstubAllEnvs();
  });

  const request = (query = "") => new NextRequest(`http://localhost:6809/api${query}`);
  const withId = (id: string) => ({ params: Promise.resolve({ id }) });

  it("counts only the user's repos in the collection list", async () => {
    const body = await (await collectionsRoute.GET(request())).json();

    expect(body).toMatchObject([{ id: mine.collection, repoCount: 1 }]);
  });

  it("opens a collection with only the user's repos and tags", async () => {
    const body = await (await collectionRoute.GET(request(), withId(mine.collection))).json();

    expect(body).toMatchObject({
      repoCount: 1,
      repos: [{ id: repoId, repoTags: [{ tagId: mine.tag }] }],
      repoCollections: [{ repoId }],
    });
  });

  it("answers for another user's collection as for a missing one", async () => {
    const answer = async (id: string) => {
      const response = await collectionRoute.GET(request(), withId(id));
      return { status: response.status, body: await response.json() };
    };

    const missing = { status: 404, body: { error: "Collection not found" } };
    expect(await answer("missing")).toEqual(missing);
    expect(await answer(theirs.collection)).toEqual(missing);
  });

  it("counts and previews only the user's repos in the project list", async () => {
    const body = await (await projectsRoute.GET(request())).json();

    expect(body).toMatchObject([
      {
        id: mine.project,
        repoCount: 1,
        previewRepos: [{ fullName: "ada/busy" }],
        projectRepos: [{ repoId }],
      },
    ]);
  });

  it("opens a project with only the user's repos, and counts only the user's projects", async () => {
    const body = await (await projectRoute.GET(request(), withId(mine.project))).json();

    expect(body.projectRepos).toMatchObject([{ repoId }]);
    expect(body.projectCounts).toEqual({ [repoId]: 0 });
  });

  it("exports a project with only the user's repos", async () => {
    const body = await (await exportRoute.GET(request(), withId(mine.project))).json();

    expect(body.repos).toMatchObject([{ fullName: "ada/busy" }]);
  });

  it("lists a repo's collections only when both are the user's", async () => {
    const answer = async (id: string) =>
      (await repoCollectionsRoute.GET(request(), withId(id))).json();

    expect(await answer(repoId)).toMatchObject([{ id: mine.collection }]);
    expect(await answer(other.repoId)).toEqual([]);
  });

  it("lists repos with only the user's tags and collections", async () => {
    const { repos } = await (await reposRoute.GET(request("?limit=10"))).json();

    expect(repos).toMatchObject([
      {
        id: repoId,
        repoTags: [{ tagId: mine.tag }],
        repoCollections: [{ collectionId: mine.collection }],
      },
    ]);
  });

  it("counts only the user's repos in the tag list", async () => {
    const body = await (await tagsRoute.GET(request())).json();

    expect(body).toMatchObject([{ id: mine.tag, repoCount: 1 }]);
  });
});
