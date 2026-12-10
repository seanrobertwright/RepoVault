// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as collectionRoute from "@/app/api/collections/[id]/route";
import * as collectionReposRoute from "@/app/api/collections/[id]/repos/route";
import * as repoCollectionsRoute from "@/app/api/repos/[id]/collections/route";
import { prisma } from "@/lib/prisma";
import {
  answer,
  PRIVATE_NOTES,
  PRIVATE_TAG,
  publicDetailsOf,
  removeUsers,
  savedData,
  saveRepo,
  saveRepoWithPrivateData,
  signInTwoUsers,
  type TestUser,
} from "../helpers/two-users";

// The handlers run against the real Auth.js and database. Only what Next.js gives
// a running handler is replaced: the request's headers.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const asJson = (value: object) => JSON.parse(JSON.stringify(value));
const request = (method: string, json?: unknown, query = "") =>
  new NextRequest(`http://localhost:6809/api${query}`, {
    method,
    body: json === undefined ? undefined : JSON.stringify(json),
  });

describe("collections of two users", () => {
  let ada: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
  });

  const createCollection = (user: TestUser, repoIds: string[] = []) =>
    prisma.collection.create({
      data: {
        name: "Reading list",
        userId: user.userId,
        repoCollections: { create: repoIds.map((repoId) => ({ repoId })) },
      },
    });

  it("answers for another user's collection as for one that doesn't exist, and changes nothing", async () => {
    const { repo: bobsRepo, collection: bobs } = await saveRepoWithPrivateData(bob, "gamma");
    const adasRepo = await saveRepo(ada, "alpha");
    const before = await savedData(bob);
    const notFound = { status: 404, body: { error: "Collection not found" } };

    const { GET, PATCH, DELETE } = collectionRoute;
    const { POST: addRepo, DELETE: removeRepo } = collectionReposRoute;
    for (const id of [bobs.id, "missing"]) {
      expect(await answer(await GET(request("GET"), at(id)))).toEqual(notFound);
      expect(await answer(await PATCH(request("PATCH", { name: "Taken" }), at(id)))).toEqual(notFound);
      expect(await answer(await DELETE(request("DELETE"), at(id)))).toEqual(notFound);
      expect(await answer(await addRepo(request("POST", { repoId: adasRepo.id }), at(id)))).toEqual(notFound);
      expect(
        await answer(await removeRepo(request("DELETE", undefined, `?repoId=${bobsRepo.id}`), at(id))),
      ).toEqual(notFound);
    }

    expect(await savedData(bob)).toEqual(before);
  });

  it("answers for another user's repo as for one that doesn't exist, and changes nothing", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const mine = await createCollection(ada);
    const before = [await savedData(ada), await savedData(bob)];
    const notFound = { status: 404, body: { error: "Repo not found" } };

    const { POST: addRepo, DELETE: removeRepo } = collectionReposRoute;
    for (const repoId of [bobsRepo.id, "missing"]) {
      expect(await answer(await addRepo(request("POST", { repoId }), at(mine.id)))).toEqual(notFound);
      expect(
        await answer(await removeRepo(request("DELETE", undefined, `?repoId=${repoId}`), at(mine.id))),
      ).toEqual(notFound);
      expect(await answer(await repoCollectionsRoute.GET(request("GET"), at(repoId)))).toEqual(notFound);
    }

    expect([await savedData(ada), await savedData(bob)]).toEqual(before);
  });

  it("lists only the user's own collections for a repo that is also in another user's", async () => {
    const { repo, collection } = await saveRepoWithPrivateData(bob, "gamma");
    await createCollection(ada, [repo.id]);

    incoming.headers = bob.headers;
    const { body } = await answer(await repoCollectionsRoute.GET(request("GET"), at(repo.id)));

    expect(body).toEqual([{ id: collection.id, name: collection.name, color: collection.color }]);
  });

  it("doesn't let a repo's owner take it out of another user's collection", async () => {
    const { repo } = await saveRepoWithPrivateData(bob, "gamma");
    const adas = await createCollection(ada, [repo.id]);
    const before = [await savedData(ada), await savedData(bob)];
    incoming.headers = bob.headers;

    const remove = async (collectionId: string) =>
      answer(
        await repoCollectionsRoute.DELETE(
          request("DELETE", undefined, `?collectionId=${collectionId}`),
          at(repo.id),
        ),
      );

    expect(await remove(adas.id)).toEqual(await remove("missing"));
    expect([await savedData(ada), await savedData(bob)]).toEqual(before);
  });

  it("shows only the public GitHub details of another user's repo that is already in a collection", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const adasRepo = await saveRepo(ada, "alpha", { notes: "my own notes" });
    const mine = await createCollection(ada, [adasRepo.id, bobsRepo.id]);

    const { status, body } = await answer(await collectionRoute.GET(request("GET"), at(mine.id)));

    expect(status).toBe(200);
    expect(body.repoCount).toBe(2);
    const [own, shared] = [adasRepo, bobsRepo].map((repo) =>
      body.repos.find(({ id }: { id: string }) => id === repo.id),
    );
    expect(own).toMatchObject({ fullName: "acme/alpha", notes: "my own notes", userId: ada.userId });
    expect(shared).toEqual({ ...asJson(publicDetailsOf(bobsRepo)), repoTags: [] });
    expect(JSON.stringify(body)).not.toMatch(new RegExp(`${PRIVATE_NOTES}|${PRIVATE_TAG}|${bob.userId}`));
  });

  it("removes another user's repo from the user's own collection, and leaves the repo alone", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const mine = await createCollection(ada, [bobsRepo.id]);

    const { status } = await collectionReposRoute.DELETE(
      request("DELETE", undefined, `?repoId=${bobsRepo.id}`),
      at(mine.id),
    );

    expect(status).toBe(200);
    expect((await savedData(ada)).collections[0].repoCollections).toEqual([]);
    expect((await savedData(bob)).repos[0]).toMatchObject({
      notes: PRIVATE_NOTES,
      repoTags: [expect.anything()],
      repoCollections: [expect.anything()],
    });
  });
});
