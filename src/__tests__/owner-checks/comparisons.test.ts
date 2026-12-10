// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as comparisonRoute from "@/app/api/compare/[id]/route";
import { POST } from "@/app/api/compare/route";
import { prisma } from "@/lib/prisma";
import {
  answer,
  publicDetailsOf,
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

const save = async (repoIds: unknown) =>
  answer(
    await POST(
      new NextRequest("http://localhost:6809/api/compare", {
        method: "POST",
        body: JSON.stringify({ repoIds, title: "Versus" }),
      }),
    ),
  );

describe("comparisons of two users", () => {
  let ada: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
  });

  afterEach(() => removeUsers(ada, bob));

  it("refuses to save another user's repo as it refuses one that doesn't exist", async () => {
    const adasRepo = await saveRepo(ada, "alpha");
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const before = await savedData(ada);

    for (const other of [bobsRepo.id, "missing"]) {
      expect(await save([adasRepo.id, other])).toEqual({
        status: 404,
        body: { error: "Repo not found" },
      });
    }

    expect(await savedData(ada)).toEqual(before);
  });

  it("saves the user's own repos, and repos that are only on GitHub", async () => {
    const adasRepo = await saveRepo(ada, "alpha");
    const repoIds = [adasRepo.id, "github:acme/unsaved"];

    const { status, body } = await save(repoIds);

    expect(status).toBe(201);
    expect(JSON.parse(body.comparison.repoIds)).toEqual(repoIds);
  });

  it("shows only the public GitHub details of another user's repo that is already in one", async () => {
    const adasRepo = await saveRepo(ada, "alpha", { notes: "my own notes" });
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const comparison = await prisma.comparison.create({
      data: { userId: ada.userId, repoIds: JSON.stringify([adasRepo.id, bobsRepo.id]) },
    });

    const { status, body } = await answer(
      await comparisonRoute.GET(new NextRequest("http://localhost:6809/api"), {
        params: Promise.resolve({ id: comparison.id }),
      }),
    );

    expect(status).toBe(200);
    expect(body.repos).toEqual([
      expect.objectContaining({ id: adasRepo.id, notes: "my own notes" }),
      JSON.parse(JSON.stringify(publicDetailsOf(bobsRepo))),
    ]);
  });

  it("answers for another user's comparison as for one that doesn't exist, and changes nothing", async () => {
    const bobs = await prisma.comparison.create({ data: { userId: bob.userId, repoIds: "[]" } });
    const before = await savedData(bob);

    for (const id of [bobs.id, "missing"]) {
      for (const handler of [comparisonRoute.GET, comparisonRoute.DELETE]) {
        const response = await handler(new NextRequest("http://localhost:6809/api"), {
          params: Promise.resolve({ id }),
        });
        expect(await answer(response)).toEqual({ status: 404, body: { error: "Not found" } });
      }
    }

    expect(await savedData(bob)).toEqual(before);
  });
});
