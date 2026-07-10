import { test, expect } from "./fixtures";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";

/**
 * GRAPH-13 + GRAPH-04 gate: the Pixi v8 canvas is leak-free across navigate-away-
 * and-back cycles (exactly one live canvas, no WebGL-context-lost warning) and the
 * pixi-viewport pans and zooms within the 0.05–4 clamp.
 *
 * The graph route returns notFound() unless the session user OWNS the repo
 * (T-24-01), so we seed a repo + commits + CommitLayout owned by the e2e test user
 * directly (mirroring e2e/auth-setup.ts) and tear it down afterwards.
 */
// Keep both tests on ONE worker: the libsql adapter serializes at the connection
// level, so parallel workers each running beforeAll seed the shared dev.db
// concurrently and deadlock (same reason vitest.config sets fileParallelism:false).
test.describe.configure({ mode: "serial" });

const adapter = new PrismaLibSql({
  url: process.env.DATABASE_URL || "file:./dev.db",
});
const prisma = new PrismaClient({ adapter });

const OWNER = "e2euser";
const REPO = "graphdemo";
const FULL_NAME = `${OWNER}/${REPO}`;
const REPO_ID = "e2e-graph-repo";
const TEST_USER_ID = "e2e-test-user"; // seeded by e2e/auth-setup.ts
const GRAPH_URL = `/${OWNER}/${REPO}/graph`;

const COMMITS = [
  { sha: "e2e0000000000000000000000000000000000001", lane: 0, row: 0 },
  { sha: "e2e0000000000000000000000000000000000002", lane: 0, row: 1 },
  { sha: "e2e0000000000000000000000000000000000003", lane: 1, row: 2 },
];

test.beforeAll(async () => {
  await prisma.repo.upsert({
    where: { id: REPO_ID },
    update: { userId: TEST_USER_ID, fullName: FULL_NAME },
    create: {
      id: REPO_ID,
      githubId: 990000001,
      fullName: FULL_NAME,
      name: REPO,
      owner: OWNER,
      url: `https://github.com/${FULL_NAME}`,
      userId: TEST_USER_ID,
    },
  });

  for (const c of COMMITS) {
    await prisma.commit.upsert({
      where: { repoId_sha: { repoId: REPO_ID, sha: c.sha } },
      update: {},
      create: {
        repoId: REPO_ID,
        sha: c.sha,
        authorName: "E2E",
        authorEmail: "e2e@test.local",
        authoredAt: new Date(),
        committerName: "E2E",
        committerEmail: "e2e@test.local",
        committedAt: new Date(),
        message: `seed ${c.sha.slice(0, 7)}`,
        unreachable: false,
      },
    });
    await prisma.commitLayout.upsert({
      where: { repoId_commitSha: { repoId: REPO_ID, commitSha: c.sha } },
      update: { x: c.lane, y: c.row, laneIdx: c.lane, layoutVersion: 1 },
      create: {
        repoId: REPO_ID,
        commitSha: c.sha,
        x: c.lane,
        y: c.row,
        laneIdx: c.lane,
        layoutVersion: 1,
      },
    });
  }

  // A parent edge so the world spans more than one row/lane.
  await prisma.commitParent.upsert({
    where: {
      repoId_childSha_parentSha: {
        repoId: REPO_ID,
        childSha: COMMITS[0].sha,
        parentSha: COMMITS[1].sha,
      },
    },
    update: {},
    create: {
      repoId: REPO_ID,
      childSha: COMMITS[0].sha,
      parentSha: COMMITS[1].sha,
      parentIndex: 0,
    },
  });
});

test.afterAll(async () => {
  await prisma.commitParent.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.commitLayout.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.commit.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.repo.deleteMany({ where: { id: REPO_ID } });
  await prisma.$disconnect();
});

function canvasCount(page: import("@playwright/test").Page) {
  return page.locator('[data-testid="graph-viewport"] canvas').count();
}

test.describe("graph canvas lifecycle (GRAPH-13, GRAPH-04)", () => {
  test("mounts exactly one leak-free canvas across navigate-away-and-back cycles", async ({
    page,
  }) => {
    const contextWarnings: string[] = [];
    page.on("console", (msg) => {
      const t = msg.text();
      if (/webgl.*context.*lost|context lost|context-lost/i.test(t)) {
        contextWarnings.push(t);
      }
    });

    await page.goto(GRAPH_URL);
    const host = page.locator('[data-testid="graph-viewport"]');
    await expect(host).toBeVisible();
    await expect
      .poll(() => canvasCount(page), { timeout: 15_000 })
      .toBe(1);

    // Navigate away and back 3+ times; the live canvas count must stay at 1.
    for (let i = 0; i < 4; i++) {
      await page.goto("/");
      await page.goto(GRAPH_URL);
      await expect(host).toBeVisible();
      await expect.poll(() => canvasCount(page), { timeout: 15_000 }).toBe(1);
    }

    expect(contextWarnings, contextWarnings.join("\n")).toHaveLength(0);
  });

  test("pans (drag → center changes) and zooms (wheel → scale changes) within clamp", async ({
    page,
  }) => {
    await page.goto(GRAPH_URL);
    const host = page.locator('[data-testid="graph-viewport"]');
    await expect.poll(() => canvasCount(page), { timeout: 15_000 }).toBe(1);
    // Wait for the viewport to publish its initial hooks.
    await expect(host).toHaveAttribute("data-graph-center", /.+/, { timeout: 15_000 });

    const box = (await host.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // Drag to pan → data-graph-center must change.
    const centerBefore = await host.getAttribute("data-graph-center");
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 120, cy - 80, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(() => host.getAttribute("data-graph-center"), { timeout: 5_000 })
      .not.toBe(centerBefore);

    // Wheel to zoom → data-graph-scale must change and stay within [0.05, 4].
    const scaleBefore = Number(await host.getAttribute("data-graph-scale"));
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -400);
    await expect
      .poll(() => Number(host.getAttribute("data-graph-scale")), { timeout: 5_000 })
      .not.toBe(scaleBefore);
    const scaleAfter = Number(await host.getAttribute("data-graph-scale"));
    expect(scaleAfter).toBeGreaterThanOrEqual(0.05);
    expect(scaleAfter).toBeLessThanOrEqual(4);
  });
});
