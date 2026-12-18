// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as dashboardPage } from "@/app/api/pages/dashboard/route";
import { GET as repoPage } from "@/app/api/pages/repos/[id]/route";
import { GET as reposPage } from "@/app/api/pages/repos/route";
import { GET as listRepos } from "@/app/api/repos/route";
import { prisma } from "@/lib/prisma";
import {
  PRIVATE_COLLECTION,
  PRIVATE_TAG,
  removeUsers,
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

  it("shows no page for another user's repo", async () => {
    const { repo } = await saveRepoWithPrivateData(bob, "gamma");

    expect((await repoPage(request, at(repo.id))).status).toBe(404);
  });
});
