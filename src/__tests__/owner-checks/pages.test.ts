// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as collectionPage } from "@/app/api/pages/collections/[id]/route";
import { GET as comparePage } from "@/app/api/pages/compare/route";
import { GET as dashboardPage } from "@/app/api/pages/dashboard/route";
import { GET as projectPage } from "@/app/api/pages/projects/[id]/route";
import { GET as projectsPage } from "@/app/api/pages/projects/route";
import { GET as repoPage } from "@/app/api/pages/repos/[id]/route";
import { GET as reposPage } from "@/app/api/pages/repos/route";
import { GET as listRepos } from "@/app/api/repos/route";
import { prisma } from "@/lib/prisma";
import {
  PRIVATE_COLLECTION,
  PRIVATE_NOTES,
  PRIVATE_TAG,
  removeUsers,
  saveRepo,
  saveRepoWithPrivateData,
  signInTwoUsers,
  type TestUser,
} from "../helpers/two-users";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const request = new Request("http://localhost:6809/api/pages");
const at = (id: string) => ({ params: Promise.resolve({ id }) });

/** The data that a page's endpoint sends the browser. */
async function load(answer: Promise<Response>) {
  const response = await answer;
  expect(response.status).toBe(200);
  return response.json();
}

describe("pages of two users", () => {
  let ada: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
  });

  afterEach(() => removeUsers(ada, bob));

  /** Nothing that only Bob should see. */
  const expectNothingOfBobs = (text: string) => {
    for (const secret of [PRIVATE_NOTES, PRIVATE_TAG, PRIVATE_COLLECTION, bob.userId]) {
      expect(text).not.toContain(secret);
    }
  };

  it("shows another user's repo in a collection with only its public GitHub details", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const collection = await prisma.collection.create({
      data: {
        name: "Mine",
        userId: ada.userId,
        repoCollections: { create: { repoId: bobsRepo.id } },
      },
    });

    const page = await load(collectionPage(request, at(collection.id)));

    expect(page.repos).toEqual([
      expect.objectContaining({
        id: bobsRepo.id,
        fullName: "acme/gamma",
        description: "About gamma",
        // How Bob saved it is for Bob to know.
        source: "manual",
        tags: [],
      }),
    ]);
    expectNothingOfBobs(JSON.stringify(page));
  });

  it("shows the owner of a repo only their own tags and collections on it", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    await prisma.collection.create({
      data: {
        name: "ada-collection",
        userId: ada.userId,
        repoCollections: { create: { repoId: bobsRepo.id } },
      },
    });
    await prisma.tag.create({
      data: { name: "ada-tag", userId: ada.userId, repoTags: { create: { repoId: bobsRepo.id } } },
    });

    incoming.headers = bob.headers;
    const pages = [
      await load(repoPage(request, at(bobsRepo.id))),
      await load(reposPage()),
      await load(dashboardPage()),
      await load(listRepos(new NextRequest("http://localhost:6809/api/repos"))),
    ].map((page) => JSON.stringify(page));

    for (const page of pages) {
      expect(page).toContain(PRIVATE_TAG);
      expect(page).not.toContain("ada-tag");
      expect(page).not.toContain("ada-collection");
    }
    expect(pages[0]).toContain(PRIVATE_COLLECTION);
    expect(pages[3]).toContain(PRIVATE_COLLECTION);
  });

  it("shows another user's repo in a project with only its public GitHub details", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const link = { projectRepos: { create: { repoId: bobsRepo.id, status: "using" } } };
    await prisma.project.create({ data: { name: "Bob's project", userId: bob.userId, ...link } });
    const project = await prisma.project.create({
      data: { name: "Mine", userId: ada.userId, ...link },
    });

    const page = await load(projectPage(request, at(project.id)));

    expect(page.projectCounts).toEqual({ [bobsRepo.id]: 0 });
    expect(page.projectRepos[0].repo).toEqual({
      id: bobsRepo.id,
      viewerId: "github:acme/gamma",
      fullName: "acme/gamma",
      name: "gamma",
      owner: "acme",
      description: "About gamma",
      language: null,
      stargazersCount: 0,
      url: "https://github.com/acme/gamma",
      topics: null,
    });
    expectNothingOfBobs(JSON.stringify(page));
    expectNothingOfBobs(JSON.stringify(await load(projectsPage())));
  });

  it("shows another user's repo in an older comparison with only its public GitHub details", async () => {
    const adasRepo = await saveRepo(ada, "alpha");
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    await prisma.comparison.create({
      data: { userId: ada.userId, repoIds: JSON.stringify([adasRepo.id, bobsRepo.id]) },
    });

    const page = await load(comparePage());

    expect(page.allRepos.map(({ id }: { id: string }) => id)).toEqual([adasRepo.id]);
    expect(page.savedComparisons[0].repos).toContainEqual({
      id: bobsRepo.id,
      name: "gamma",
      owner: "acme",
      fullName: "acme/gamma",
    });
    expectNothingOfBobs(JSON.stringify(page));
  });

  it("shows no page for another user's collection, project or repo", async () => {
    const { repo, collection } = await saveRepoWithPrivateData(bob, "gamma");
    const project = await prisma.project.create({ data: { name: "Bob's", userId: bob.userId } });

    for (const answer of [
      collectionPage(request, at(collection.id)),
      projectPage(request, at(project.id)),
      repoPage(request, at(repo.id)),
    ]) {
      expect((await answer).status).toBe(404);
    }
  });
});
