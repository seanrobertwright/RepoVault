// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady, seedRepo } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as reposRoute from "../repos/route";

const incoming = vi.hoisted(() => {
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

// The database can link a tag or collection to a repo of another user, which must not show.
describe("reading a vault that is linked to another user's items", () => {
  let userId: string;
  let repoId: string;
  let other: { userId: string; repoId: string };
  let mine: { collection: string; tag: string };
  let theirs: { collection: string; tag: string };

  const createItems = async (owner: string) => {
    const [collection, tag] = await Promise.all([
      prisma.collection.create({ data: { userId: owner, name: "Work" } }),
      prisma.tag.create({ data: { userId: owner, name: "rust" } }),
    ]);
    return { collection: collection.id, tag: tag.id };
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
  });

  afterAll(async () => {
    await cleanupUser(userId);
    await cleanupUser(other.userId);
    vi.unstubAllEnvs();
  });

  const request = (query = "") => new NextRequest(`http://localhost:6809/api${query}`);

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
});
