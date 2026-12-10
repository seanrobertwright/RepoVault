// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady, seedRepo } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";
import * as comparisonRoute from "../[id]/route";
import * as comparisonsRoute from "../route";

const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

// The API saves any IDs it is given, so a comparison can name another user's repo.
describe("a saved comparison that names another user's repo", () => {
  let userId: string;
  let other: { userId: string; repoId: string };
  let comparisonId: string;

  beforeAll(async () => {
    await ensureReady();
    const user = await signIn(null);
    userId = user.userId;
    incoming.headers = user.headers;
    other = await seedRepo("compare-other");
    const { id } = await prisma.comparison.create({
      data: { userId, repoIds: JSON.stringify([other.repoId, "missing"]) },
    });
    comparisonId = id;
  });

  afterAll(async () => {
    await cleanupUser(userId);
    await cleanupUser(other.userId);
    vi.unstubAllEnvs();
  });

  it("is listed without that repo's details", async () => {
    const { comparisons } = await (await comparisonsRoute.GET()).json();

    expect(comparisons).toMatchObject([{ id: comparisonId, repos: [] }]);
  });

  it("opens without that repo's details", async () => {
    const response = await comparisonRoute.GET(
      new NextRequest(`http://localhost:6809/api/compare/${comparisonId}`),
      { params: Promise.resolve({ id: comparisonId }) },
    );

    expect(response.status).toBe(200);
    expect((await response.json()).repos).toEqual([]);
  });
});
