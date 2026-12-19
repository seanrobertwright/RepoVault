import { test, expect } from "./fixtures";
import { createE2EClient, removeRepo, seedGraphRepo } from "./client";

/**
 * DRAWER-04/05/06 round-trip: the validated `?c={sha}` deep-link opens the drawer
 * on load, Esc closes it, copy-SHA flips to "Copied", and a MALFORMED `?c=` value
 * is ignored — no drawer, and critically NO `/api/github/commits` fetch fires
 * (T-24-06-01: the raw param never reaches the detail fetch).
 *
 * Like graph-uat-smoke.spec.ts, the graph page is not found unless the
 * session user OWNS the repo (T-24-01), so we seed an owned repo + a classified
 * commit directly and stub the commit-detail API so the drawer body is
 * deterministic without a live GitHub token.
 */
test.describe.configure({ mode: "serial" });

// Wide screens show the commit beside the graph instead of in the drawer.
test.use({ viewport: { width: 800, height: 900 } });

const db = createE2EClient();

const OWNER = "e2euser";
const REPO = "drawerdemo";
const FULL_NAME = `${OWNER}/${REPO}`;
const REPO_ID = "e2e-drawer-repo";
const TEST_USER_ID = "e2e-test-user"; // seeded by e2e/auth-setup.ts
const GRAPH_URL = `/${OWNER}/${REPO}/graph`;

const SHA = "dced0000000000000000000000000000000000a1";
const PARENT_SHA = "dced0000000000000000000000000000000000a2";

test.beforeAll(async () => {
  await seedGraphRepo(db, {
    id: REPO_ID,
    githubId: 990000002,
    owner: OWNER,
    name: REPO,
    userId: TEST_USER_ID,
    commits: [SHA, PARENT_SHA],
    classified: { [SHA]: { types: ["feat"], domains: ["ui"], explanation: "Adds the drawer." } },
  });
});

test.afterAll(async () => {
  await removeRepo(db, REPO_ID);
  db.close();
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
