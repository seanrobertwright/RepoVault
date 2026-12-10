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

// Two users can't each have an entry for one GitHub repo, so a collection or project can
// hold a repo that another user saved first. It shows only what GitHub shows of that repo.
// The database can also link a tag or collection to a repo of another user, which must not show.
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

  it("counts every repo in the collection list", async () => {
    const body = await (await collectionsRoute.GET(request())).json();

    expect(body).toMatchObject([{ id: mine.collection, repoCount: 2 }]);
  });

  it("opens a collection with only the public details of another user's repo", async () => {
    const body = await (await collectionRoute.GET(request(), withId(mine.collection))).json();

    expect(body.repoCount).toBe(2);
    const repos = new Map(body.repos.map((repo: { id: string }) => [repo.id, repo]));
    expect(repos.get(repoId)).toMatchObject({ repoTags: [{ tagId: mine.tag }] });
    expect(repos.get(other.repoId)).toMatchObject({ repoTags: [] });
    expect(repos.get(other.repoId)).not.toHaveProperty("notes");
    expect(repos.get(other.repoId)).not.toHaveProperty("userId");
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

  it("counts and previews every repo in the project list", async () => {
    const body = await (await projectsRoute.GET(request())).json();

    expect(body).toMatchObject([
      {
        id: mine.project,
        repoCount: 2,
        previewRepos: expect.arrayContaining([expect.objectContaining({ fullName: "ada/busy" })]),
      },
    ]);
    expect(body[0].previewRepos).toHaveLength(2);
  });

  it("opens a project with the public details of every repo, and counts only the user's projects", async () => {
    const body = await (await projectRoute.GET(request(), withId(mine.project))).json();

    const repos = new Map(
      body.projectRepos.map((member: { repoId: string; repo: object }) => [member.repoId, member.repo]),
    );
    expect([...repos.keys()].sort()).toEqual([repoId, other.repoId].sort());
    expect(repos.get(other.repoId)).not.toHaveProperty("notes");
    expect(repos.get(other.repoId)).not.toHaveProperty("userId");
    expect(body.projectCounts).toEqual({ [repoId]: 0, [other.repoId]: 0 });
  });

  it("exports a project with every repo", async () => {
    const body = await (await exportRoute.GET(request(), withId(mine.project))).json();

    expect(body.repos).toHaveLength(2);
    expect(body.repos).toContainEqual(expect.objectContaining({ fullName: "ada/busy" }));
  });

  it("lists a repo's collections only when both are the user's", async () => {
    const answer = async (id: string) =>
      (await repoCollectionsRoute.GET(request(), withId(id))).json();

    expect(await answer(repoId)).toMatchObject([{ id: mine.collection }]);
    expect(await answer(other.repoId)).toEqual({ error: "Repo not found" });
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
