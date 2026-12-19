// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { buildUserContext } from "@/lib/scout-ai/context";
import { PRIVATE_TAG, removeUsers, saveRepoWithPrivateData, signInTwoUsers, type TestUser } from "../helpers/two-users";

describe("recommending with two users", () => {
  let ada: TestUser;
  let bob: TestUser;

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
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
