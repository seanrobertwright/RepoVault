// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as importStars } from "@/app/api/import/stars/route";
import { prisma } from "@/lib/prisma";
import { buildUserContext } from "@/lib/scout-ai/context";
import {
  answer,
  PRIVATE_TAG,
  removeUsers,
  savedData,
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

/** A starred repo as GitHub lists it. */
const starred = (id: number, name: string) => ({
  id,
  name,
  full_name: `acme/${name}`,
  owner: { login: "acme" },
  description: "From GitHub",
  html_url: `https://github.com/acme/${name}`,
  homepage: null,
  language: "Rust",
  stargazers_count: 50,
  forks_count: 5,
  open_issues_count: 1,
  archived: false,
  fork: false,
  pushed_at: "2026-12-01T00:00:00Z",
  topics: ["cli"],
});

describe("importing and recommending with two users", () => {
  let ada: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
    vi.unstubAllGlobals();
  });

  it("updates the user's own entries, and leaves another user's as it was", async () => {
    const adasRepo = await saveRepo(ada, "alpha");
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const before = await savedData(bob);
    vi.stubGlobal("fetch", async () =>
      Response.json([starred(adasRepo.githubId, "alpha"), starred(bobsRepo.githubId, "gamma")]),
    );

    const { status, body } = await answer(await importStars());

    expect(status).toBe(200);
    expect(body.stats).toEqual({ created: 0, updated: 1, tagsCreated: 1 });
    expect((await savedData(ada)).repos[0]).toMatchObject({
      stargazersCount: 50,
      repoTags: [expect.anything()],
    });
    expect(await savedData(bob)).toEqual(before);
  });

  it("recommends from the user's own tags only", async () => {
    const { repo } = await saveRepoWithPrivateData(bob, "gamma");
    await prisma.tag.create({
      data: { name: "ada-tag", userId: ada.userId, repoTags: { create: { repoId: repo.id } } },
    });

    const { userContext } = await buildUserContext(bob.userId);

    expect(userContext.repos[0].tags).toEqual([PRIVATE_TAG]);
  });
});
