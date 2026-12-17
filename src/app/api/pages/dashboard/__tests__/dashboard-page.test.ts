// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { storeSession } from "@/__tests__/helpers/session";
import { prisma } from "@/lib/prisma";

// The handler runs against the real session table and database. Only what Next.js gives
// a running handler is replaced: the request's headers.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const LAST_WEEK = new Date("2026-11-30T08:00:00.000Z");
const YESTERDAY = new Date("2026-12-07T09:30:00.000Z");

/** The cookie each signed-in user's browser sends, by name. */
const cookies = new Map<string, string>();

async function getDashboard(name?: string) {
  const { GET } = await import("../route");
  incoming.headers = new Headers({ host: "localhost:6809", "x-forwarded-proto": "http" });
  const cookie = name === undefined ? undefined : cookies.get(name);
  if (cookie) incoming.headers.set("cookie", cookie);
  return GET();
}

/** A signed-in user, whose name getDashboard() takes. */
async function signInAs(name: string) {
  const user = await prisma.user.create({ data: { name } });
  cookies.set(name, await storeSession(user.id, new Date("2999-01-01T00:00:00.000Z")));
  return user.id;
}

describe("GET /api/pages/dashboard", () => {
  let ownerId: string;
  let otherId: string;

  beforeEach(async () => {
    vi.resetModules();
    await ensureReady();
    ownerId = await signInAs("dashboard-owner");
    otherId = await signInAs("dashboard-other");
  });

  afterEach(async () => {
    await cleanupUser(ownerId);
    await cleanupUser(otherId);
    vi.unstubAllEnvs();
  });

  it("refuses a signed-out request", async () => {
    const response = await getDashboard();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it("returns the user's own repos, most recent activity first", async () => {
    await prisma.repo.create({
      data: {
        userId: ownerId,
        githubId: 38000001,
        name: "quiet",
        owner: "octo",
        fullName: "octo/quiet",
        url: "https://github.com/octo/quiet",
        source: "star",
        lastActivityAt: LAST_WEEK,
      },
    });
    const busy = await prisma.repo.create({
      data: {
        userId: ownerId,
        githubId: 38000002,
        name: "busy",
        owner: "octo",
        fullName: "octo/busy",
        description: "A fork with tags",
        language: "Rust",
        stargazersCount: 7,
        forksCount: 3,
        url: "https://github.com/octo/busy",
        source: "fork",
        isFork: true,
        parentFullName: "upstream/busy",
        behindBy: 4,
        aheadBy: 1,
        forkCheckedAt: LAST_WEEK,
        lastActivityAt: YESTERDAY,
        latestRelease: "v1.2.0",
        notes: "Not part of the dashboard",
        repoTags: {
          create: { tag: { create: { userId: ownerId, name: "cli", color: "#00ffff" } } },
        },
      },
      include: { repoTags: true },
    });
    await prisma.repo.create({
      data: {
        userId: otherId,
        githubId: 38000003,
        name: "private",
        owner: "someone-else",
        fullName: "someone-else/private",
        url: "https://github.com/someone-else/private",
        source: "own",
        lastActivityAt: YESTERDAY,
      },
    });

    const response = await getDashboard("dashboard-owner");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.initialRepos.map((repo: { fullName: string }) => repo.fullName)).toEqual([
      "octo/busy",
      "octo/quiet",
    ]);
    expect(body.initialRepos[0]).toEqual({
      id: busy.id,
      name: "busy",
      owner: "octo",
      fullName: "octo/busy",
      description: "A fork with tags",
      language: "Rust",
      stargazersCount: 7,
      forksCount: 3,
      source: "fork",
      isFork: true,
      parentFullName: "upstream/busy",
      behindBy: 4,
      aheadBy: 1,
      forkCheckedAt: "2026-11-30T08:00:00.000Z",
      lastActivityAt: "2026-12-07T09:30:00.000Z",
      latestRelease: "v1.2.0",
      url: "https://github.com/octo/busy",
      tags: [{ id: busy.repoTags[0].tagId, name: "cli", color: "#00ffff" }],
    });
  });

  it("returns an empty list when nothing has been imported", async () => {
    const response = await getDashboard("dashboard-owner");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ initialRepos: [] });
  });
});
