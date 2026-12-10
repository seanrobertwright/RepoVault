// @vitest-environment node
import { NextRequest } from "next/server";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CollectionPage from "@/app/(dashboard)/collections/[id]/page";
import ComparePage from "@/app/(dashboard)/compare/page";
import DashboardPage from "@/app/(dashboard)/page";
import ProjectPage from "@/app/(dashboard)/projects/[id]/page";
import ProjectsPage from "@/app/(dashboard)/projects/page";
import RepoPage from "@/app/(dashboard)/repos/[id]/page";
import AllReposPage from "@/app/(dashboard)/repos/page";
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

const incoming = vi.hoisted(() => {
  // Auth.js reads its secret when it is imported.
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const at = (id: string) => ({ params: Promise.resolve({ id }) });
/** What the server sends the browser for this page: the props of its components. */
const sent = (page: unknown) =>
  JSON.stringify(page, (key, value) => (key === "type" || key === "_owner" ? undefined : value));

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

    const page = (await CollectionPage(at(collection.id))) as ReactElement<{ repos: object[] }>;

    expect(page.props.repos).toEqual([
      expect.objectContaining({
        id: bobsRepo.id,
        fullName: "acme/gamma",
        description: "About gamma",
        // How Bob saved it is for Bob to know.
        source: "manual",
        tags: [],
      }),
    ]);
    expectNothingOfBobs(sent(page));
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
      await RepoPage(at(bobsRepo.id)),
      await AllReposPage(),
      await DashboardPage(),
      await listRepos(new NextRequest("http://localhost:6809/api/repos")).then((r) => r.json()),
    ].map(sent);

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

    const page = (await ProjectPage(at(project.id))) as ReactElement<{
      projectCounts: object;
      projectRepos: { repo: object }[];
    }>;

    expect(page.props.projectCounts).toEqual({ [bobsRepo.id]: 0 });
    expect(page.props.projectRepos[0].repo).toEqual({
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
    expectNothingOfBobs(sent(page));
    expectNothingOfBobs(sent(await ProjectsPage()));
  });

  it("shows another user's repo in an older comparison with only its public GitHub details", async () => {
    const adasRepo = await saveRepo(ada, "alpha");
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    await prisma.comparison.create({
      data: { userId: ada.userId, repoIds: JSON.stringify([adasRepo.id, bobsRepo.id]) },
    });

    const page = (await ComparePage({ searchParams: Promise.resolve({}) })) as ReactElement<{
      allRepos: { id: string }[];
      savedComparisons: { repos: object[] }[];
    }>;

    expect(page.props.allRepos.map(({ id }) => id)).toEqual([adasRepo.id]);
    expect(page.props.savedComparisons[0].repos).toContainEqual({
      id: bobsRepo.id,
      name: "gamma",
      owner: "acme",
      fullName: "acme/gamma",
    });
    expectNothingOfBobs(sent(page));
  });

  it("shows no page for another user's collection, project or repo", async () => {
    const { repo, collection } = await saveRepoWithPrivateData(bob, "gamma");
    const project = await prisma.project.create({ data: { name: "Bob's", userId: bob.userId } });

    for (const page of [CollectionPage(at(collection.id)), ProjectPage(at(project.id)), RepoPage(at(repo.id))]) {
      await expect(page).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    }
  });
});
