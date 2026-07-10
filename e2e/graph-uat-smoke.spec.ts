import { test, expect } from "./fixtures";
import { navigateToRepo } from "./helpers";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";

/**
 * 24-07 pre-UAT smoke gate — a THIN, environment-tolerant security/route sanity
 * check that mechanizes the repeatable parts of the manual UAT (Task 6). It is
 * NOT full coverage: graph-lifecycle.spec.ts (24-01) and graph-drawer.spec.ts
 * (24-06) own the deep behavioral assertions; the human UAT owns the visual /
 * real-repo scenarios in 24-UAT-CHECKLIST.md.
 *
 * What this proves, cheaply, in a real browser before any human UAT begins:
 *   1. The authenticated `/{owner}/{repo}/graph` route mounts (no redirect to
 *      /login, no unhandled error boundary) — tolerating empty data.
 *   2. A malformed `?c=` (`notahex`, `zzzzzzz`) opens NO commit drawer.
 *   3. A foreign-but-valid-charset 40-char hex SHA (not in this repo) opens NO
 *      drawer and fires NO commit-detail fetch — proving the 24-06 mitigation
 *      (resolveCommitSha resolves foreign/malformed values to null, never
 *      fetched, never routed: T-24-06-01 / T-24-06-03).
 *
 * The graph route returns notFound() unless the session user OWNS the repo
 * (T-24-01), so — like graph-drawer.spec.ts — we seed an owned repo + one
 * classified commit directly and tear it down afterwards.
 */
test.describe.configure({ mode: "serial" });

const adapter = new PrismaLibSql({
  url: process.env.DATABASE_URL || "file:./dev.db",
});
const prisma = new PrismaClient({ adapter });

const OWNER = "e2euser";
const REPO = "uatsmokedemo";
const FULL_NAME = `${OWNER}/${REPO}`;
const REPO_ID = "e2e-uat-smoke-repo";
const TEST_USER_ID = "e2e-test-user"; // seeded by e2e/auth-setup.ts
const GRAPH_URL = `/${OWNER}/${REPO}/graph`;

const SHA = "5m0ke000000000000000000000000000000000a1".replace(/[^0-9a-f]/g, "a");
const PARENT_SHA = "5m0ke000000000000000000000000000000000a2".replace(
  /[^0-9a-f]/g,
  "b"
);
// A well-formed 40-char lowercase-hex SHA that is NOT in this repo's positions
// set — the foreign-but-valid-charset IDOR probe.
const FOREIGN_SHA = "abcdef0123456789abcdef0123456789abcdef01";

test.beforeAll(async () => {
  await prisma.repo.upsert({
    where: { id: REPO_ID },
    update: { userId: TEST_USER_ID, fullName: FULL_NAME },
    create: {
      id: REPO_ID,
      githubId: 990000003,
      fullName: FULL_NAME,
      name: REPO,
      owner: OWNER,
      url: `https://github.com/${FULL_NAME}`,
      userId: TEST_USER_ID,
    },
  });

  const commits = [
    { sha: SHA, lane: 0, row: 0 },
    { sha: PARENT_SHA, lane: 0, row: 1 },
  ];
  for (const c of commits) {
    await prisma.commit.upsert({
      where: { repoId_sha: { repoId: REPO_ID, sha: c.sha } },
      update: {},
      create: {
        repoId: REPO_ID,
        sha: c.sha,
        authorName: "E2E Author",
        authorEmail: "e2e@test.local",
        authoredAt: new Date(),
        committerName: "E2E Committer",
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

  await prisma.commitParent.upsert({
    where: {
      repoId_childSha_parentSha: {
        repoId: REPO_ID,
        childSha: SHA,
        parentSha: PARENT_SHA,
      },
    },
    update: {},
    create: {
      repoId: REPO_ID,
      childSha: SHA,
      parentSha: PARENT_SHA,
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

test.describe("graph UAT smoke (route mount + deep-link input validation)", () => {
  test("authenticated graph route mounts (no /login redirect, no error boundary)", async ({
    page,
  }) => {
    await navigateToRepo(page, OWNER, REPO, "graph");

    // Not bounced to the login screen — the owned-repo RSC gate passed.
    expect(page.url()).not.toContain("/login");

    // The Graph card header always renders regardless of data state.
    await expect(
      page.getByRole("heading", { name: "Graph" })
    ).toBeVisible({ timeout: 15_000 });

    // Tolerate empty-data AND the row-graph redesign (24-11): accept the row-graph
    // surface (`row-graph-surface`) OR the legacy canvas host OR the
    // "Building graph…" / "No commits yet" surface — just assert SOMETHING
    // rendered and no unhandled error boundary blew up the route.
    const mounted = page
      .locator('[data-testid="row-graph-surface"]')
      .or(page.locator('[data-testid="graph-viewport"]'))
      .or(page.getByText("Building graph…"))
      .or(page.getByText("No commits yet"));
    await expect(mounted.first()).toBeVisible({ timeout: 15_000 });

    // Next.js default error boundary copy must not appear.
    await expect(
      page.getByText(/Application error|something went wrong/i)
    ).toHaveCount(0);
  });

  test("malformed ?c= (notahex / zzzzzzz) opens no drawer and fires no detail fetch", async ({
    page,
  }) => {
    let detailRequested = false;
    page.on("request", (req) => {
      if (req.url().includes("/api/github/commits")) detailRequested = true;
    });

    for (const bad of ["notahex", "zzzzzzz"]) {
      await page.goto(`${GRAPH_URL}?c=${bad}`);
      await expect(
        page.getByRole("heading", { name: "Graph" })
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.locator('[data-testid="commit-drawer"]')
      ).toHaveCount(0);
    }

    expect(detailRequested).toBe(false);
  });

  test("foreign-but-valid 40-char hex SHA resolves to nothing (no drawer, no fetch)", async ({
    page,
  }) => {
    let detailRequested = false;
    page.on("request", (req) => {
      if (req.url().includes("/api/github/commits")) detailRequested = true;
    });

    await page.goto(`${GRAPH_URL}?c=${FOREIGN_SHA}`);
    await expect(
      page.getByRole("heading", { name: "Graph" })
    ).toBeVisible({ timeout: 15_000 });

    // Valid charset but not in this repo's user-scoped positions set → resolves
    // to null → never opens the drawer, never fetches detail (T-24-06-03 IDOR).
    await expect(
      page.locator('[data-testid="commit-drawer"]')
    ).toHaveCount(0);
    expect(detailRequested).toBe(false);
  });
});
