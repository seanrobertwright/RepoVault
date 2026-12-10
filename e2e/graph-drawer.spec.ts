import { test, expect } from "./fixtures";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { E2E_DATABASE_URL } from "./database";

/**
 * DRAWER-04/05/06 round-trip: the validated `?c={sha}` deep-link opens the drawer
 * on load, Esc closes it, copy-SHA flips to "Copied", and a MALFORMED `?c=` value
 * is ignored — no drawer, and critically NO `/api/github/commits` fetch fires
 * (T-24-06-01: the raw param never reaches the detail fetch).
 *
 * Like graph-uat-smoke.spec.ts, the graph route returns notFound() unless the
 * session user OWNS the repo (T-24-01), so we seed an owned repo + a classified
 * commit directly and stub the commit-detail API so the drawer body is
 * deterministic without a live GitHub token.
 */
test.describe.configure({ mode: "serial" });

const adapter = new PrismaLibSql({
  url: E2E_DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

const OWNER = "e2euser";
const REPO = "drawerdemo";
const FULL_NAME = `${OWNER}/${REPO}`;
const REPO_ID = "e2e-drawer-repo";
const TEST_USER_ID = "e2e-test-user"; // seeded by e2e/auth-setup.ts
const GRAPH_URL = `/${OWNER}/${REPO}/graph`;

const SHA = "dced0000000000000000000000000000000000a1";
const PARENT_SHA = "dced0000000000000000000000000000000000a2";

test.beforeAll(async () => {
  await prisma.repo.upsert({
    where: { id: REPO_ID },
    update: { userId: TEST_USER_ID, fullName: FULL_NAME },
    create: {
      id: REPO_ID,
      githubId: 990000002,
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

  await prisma.commitClassification.upsert({
    where: { repoId_commitSha: { repoId: REPO_ID, commitSha: SHA } },
    update: {},
    create: {
      repoId: REPO_ID,
      commitSha: SHA,
      types: '["feat"]',
      domains: '["ui"]',
      explanation: "Adds the drawer.",
      modelUsed: "e2e",
      status: "classified",
    },
  });
});

test.afterAll(async () => {
  await prisma.commitClassification.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.commitParent.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.commitLayout.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.commit.deleteMany({ where: { repoId: REPO_ID } });
  await prisma.repo.deleteMany({ where: { id: REPO_ID } });
  await prisma.$disconnect();
});

/** Stub the commit-detail API so the drawer body is deterministic. */
async function stubCommitDetail(page: import("@playwright/test").Page) {
  await page.route("**/api/github/commits/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sha: SHA,
        message: "feat: add the commit drawer\n\nFull body text.",
        author: {
          name: "E2E Author",
          email: "e2e@test.local",
          date: new Date().toISOString(),
          avatar_url: null,
          login: "e2euser",
        },
        committer: {
          name: "E2E Committer",
          date: new Date().toISOString(),
          login: "e2euser",
        },
        stats: { additions: 10, deletions: 2, total: 12 },
        files: [
          { filename: "src/a.ts", status: "modified", additions: 10, deletions: 2, patch: null },
        ],
        html_url: `https://github.com/${FULL_NAME}/commit/${SHA}`,
      }),
    });
  });
}

test.describe("commit drawer round-trip (DRAWER-04/05/06)", () => {
  test("deep-link ?c={sha} opens the drawer on load; Esc closes; copy-SHA flips", async ({
    page,
  }) => {
    await stubCommitDetail(page);
    await page.goto(`${GRAPH_URL}?c=${SHA}`);

    const drawer = page.locator('[data-testid="commit-drawer"]');
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(drawer).toContainText(SHA);

    // Copy-SHA flips Copy SHA → Copied (DRAWER-04).
    await drawer.getByRole("button", { name: "Copy SHA" }).click();
    await expect(drawer.getByRole("button", { name: "Copied" })).toBeVisible();

    // Esc closes (DRAWER-05, Radix native).
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden({ timeout: 10_000 });
  });

  test("malformed ?c=<script> opens no drawer and fires NO commit-detail fetch (T-24-06-01)", async ({
    page,
  }) => {
    let detailRequested = false;
    page.on("request", (req) => {
      if (req.url().includes("/api/github/commits")) detailRequested = true;
    });

    await page.goto(`${GRAPH_URL}?c=%3Cscript%3E`);
    // Let the client island mount + resolve the (invalid) param.
    await expect(
      page.locator('[data-testid="row-graph-surface"]')
    ).toBeVisible({ timeout: 15_000 });

    await expect(page.locator('[data-testid="commit-drawer"]')).toHaveCount(0);
    expect(detailRequested).toBe(false);
  });
});
