// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/chat/save-repo/route";
import { prisma } from "@/lib/prisma";
import {
  answer,
  PRIVATE_NOTES,
  publicDetailsOf,
  removeUsers,
  savedData,
  saveRepo,
  saveRepoWithPrivateData,
  signInTwoUsers,
  type TestUser,
} from "../helpers/two-users";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

/** What the Scout page sends for a suggested repo. */
const suggestion = (githubId: number, name: string) => ({
  githubId,
  fullName: `acme/${name}`,
  name,
  owner: "acme",
  description: "Sent by the Scout page",
  url: `https://github.com/acme/${name}`,
  language: "Rust",
  stargazersCount: 99,
  forksCount: 9,
});

const save = async (json: object) =>
  answer(
    await POST(
      new NextRequest("http://localhost:6809/api/chat/save-repo", {
        method: "POST",
        body: JSON.stringify(json),
      }),
    ),
  );

describe("saving a repo from Scout", () => {
  let ada: TestUser;
  let bob: TestUser;
  /** GitHub's answer about any repo, for the signed-in user's token. */
  const github = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
    github.mockReset();
    vi.stubGlobal("fetch", github);
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
    vi.unstubAllGlobals();
  });

  it("keeps another user's entry as it was, and returns only its public GitHub details", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const mine = await prisma.collection.create({ data: { name: "Finds", userId: ada.userId } });
    const before = await savedData(bob);
    github.mockResolvedValue(Response.json({ id: bobsRepo.githubId }));

    const { status, body } = await save({
      ...suggestion(bobsRepo.githubId, "gamma"),
      collectionId: mine.id,
    });

    expect(status).toBe(201);
    expect(body).toEqual({
      success: true,
      repo: JSON.parse(JSON.stringify(publicDetailsOf(bobsRepo))),
    });
    expect((await savedData(ada)).collections[0].repoCollections).toEqual([
      expect.objectContaining({ repoId: bobsRepo.id }),
    ]);
    const after = await savedData(bob);
    const { repoCollections, ...repo } = after.repos[0];
    expect({ ...after, repos: [] }).toEqual({ ...before, repos: [] });
    expect(repo).toEqual({ ...before.repos[0], repoCollections: undefined });
    expect(repo.notes).toBe(PRIVATE_NOTES);
    expect(repoCollections).toHaveLength(2);
  });

  it("refuses another user's repo that GitHub doesn't show to the caller, such as a private one", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "secret-plan");
    const mine = await prisma.collection.create({ data: { name: "Finds", userId: ada.userId } });
    const before = [await savedData(ada), await savedData(bob)];
    github.mockResolvedValue(Response.json({ message: "Not Found" }, { status: 404 }));

    const response = await save({ ...suggestion(bobsRepo.githubId, "guess"), collectionId: mine.id });

    expect(response).toEqual({ status: 404, body: { error: "Repo not found" } });
    expect([await savedData(ada), await savedData(bob)]).toEqual(before);
    const [url, init] = github.mock.calls[0];
    expect(url).toBe(`https://api.github.com/repositories/${bobsRepo.githubId}`);
    expect(new Headers(init.headers).get("authorization")).toBe("token token-ada");
  });

  it("follows a repo that moved within GitHub, but never takes the token to another site", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const moved = (location: string) => new Response(null, { status: 301, headers: { location } });
    const elsewhere = "https://elsewhere.example/repo";
    const newAddress = "https://api.github.com/repositories/1";

    for (const [location, status] of [[newAddress, 201], [elsewhere, 404]] as const) {
      github.mockReset();
      github.mockResolvedValueOnce(moved(location));
      github.mockResolvedValueOnce(Response.json({ id: bobsRepo.githubId }));

      expect((await save(suggestion(bobsRepo.githubId, "gamma"))).status).toBe(status);
      expect(github.mock.calls.map(([url]) => url)).toEqual([
        `https://api.github.com/repositories/${bobsRepo.githubId}`,
        ...(location === newAddress ? [newAddress] : []),
      ]);
      // Otherwise fetch would follow the redirect itself, with the token.
      for (const [, init] of github.mock.calls) expect(init.redirect).toBe("manual");
    }
  });

  it("refreshes the user's own entry without asking GitHub", async () => {
    const adasRepo = await saveRepo(ada, "alpha", { notes: "my own notes" });

    const { status, body } = await save(suggestion(adasRepo.githubId, "alpha"));

    expect(status).toBe(201);
    expect(body.repo).toMatchObject({ id: adasRepo.id, notes: "my own notes", stargazersCount: 99 });
    expect(github).not.toHaveBeenCalled();
  });

  it("doesn't add the repo to another user's collection", async () => {
    const { collection } = await saveRepoWithPrivateData(bob, "gamma");
    const before = await savedData(bob);

    const { status } = await save({ ...suggestion(108_999_999, "new"), collectionId: collection.id });

    expect(status).toBe(201);
    expect(await savedData(bob)).toEqual(before);
  });
});
