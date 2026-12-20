import { test, expect } from "./fixtures";
import { navigateToRepo } from "./helpers";
import { createE2EClient, removeRepo, seedGraphRepo } from "./client";

/**
 * 24-07 pre-UAT smoke gate — a THIN, environment-tolerant security/route sanity
 * check that mechanizes the repeatable parts of the manual UAT (Task 6). It is
 * NOT full coverage: graph-drawer.spec.ts (24-06) owns the deep behavioral
 * drawer assertions; the human UAT owns the visual / real-repo scenarios in
 * 24-UAT-CHECKLIST.md.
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
 * The graph page is not found unless the session user OWNS the repo
 * (T-24-01), so — like graph-drawer.spec.ts — we seed an owned repo + one
 * classified commit directly and tear it down afterwards.
 */
test.describe.configure({ mode: "serial" });

// Wide screens show the commit beside the graph instead of in the drawer.
test.use({ viewport: { width: 800, height: 900 } });

const db = createE2EClient();

const OWNER = "e2euser";
const REPO = "uatsmokedemo";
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
  await seedGraphRepo(db, {
    id: REPO_ID,
    githubId: 990000003,
    owner: OWNER,
    name: REPO,
    userId: TEST_USER_ID,
    commits: [SHA, PARENT_SHA],
  });
});

test.afterAll(async () => {
  await removeRepo(db, REPO_ID);
  db.close();
});

test.describe("graph UAT smoke (route mount + deep-link input validation)", () => {
  test("authenticated graph route mounts (no /login redirect, no error boundary)", async ({
    page,
  }) => {
    await navigateToRepo(page, OWNER, REPO, "graph");

    // Not bounced to the login screen — the session is valid.
    expect(page.url()).not.toContain("/login");

    // The Graph card header always renders regardless of data state.
    await expect(
      page.getByRole("heading", { name: "Graph" })
    ).toBeVisible({ timeout: 15_000 });

    // Tolerate empty-data: accept the row-graph surface (`row-graph-surface`) OR
    // the "Building graph…" / "No commits yet" surface — just assert SOMETHING
    // rendered and no unhandled error boundary blew up the route.
    const mounted = page
      .locator('[data-testid="row-graph-surface"]')
      .or(page.getByText("Building graph…"))
      .or(page.getByText("No commits yet"));
    await expect(mounted.first()).toBeVisible({ timeout: 15_000 });

    // The shell's error page must not appear.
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
