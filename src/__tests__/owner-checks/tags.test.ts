// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE } from "@/app/api/repos/[id]/tags/route";
import { prisma } from "@/lib/prisma";
import {
  answer,
  removeUsers,
  savedData,
  saveRepoWithPrivateData,
  signInTwoUsers,
  type TestUser,
} from "../helpers/two-users";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

describe("tags of two users", () => {
  let ada: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = bob.headers;
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
  });

  const remove = async (repoId: string, tagId: string) =>
    answer(
      await DELETE(
        new NextRequest(`http://localhost:6809/api?tagId=${tagId}`, { method: "DELETE" }),
        { params: Promise.resolve({ id: repoId }) },
      ),
    );

  it("takes the user's own tag off their repo, but not a tag that another user put on it", async () => {
    const { repo, tag } = await saveRepoWithPrivateData(bob, "gamma");
    // Earlier imports put the importer's tags on a repo that someone else saved first.
    const adasTag = await prisma.tag.create({
      data: { name: "ada-tag", userId: ada.userId, repoTags: { create: { repoId: repo.id } } },
    });
    const before = [await savedData(ada), await savedData(bob)];

    expect(await remove(repo.id, adasTag.id)).toEqual(await remove(repo.id, "missing"));
    expect([await savedData(ada), await savedData(bob)]).toEqual(before);

    expect((await remove(repo.id, tag.id)).status).toBe(200);
    expect((await savedData(bob)).repos[0].repoTags).toEqual([
      expect.objectContaining({ tagId: adasTag.id }),
    ]);
  });
});
