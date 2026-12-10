import { expect, test as base, type Page } from "@playwright/test";
import { securityHeaders } from "../../src/shell/headers";

const IMAGE = "https://images.example.com/logo.png";
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const README = `# Busy

![Logo](${IMAGE})

Euler wrote $e^{i\\pi} + 1 = 0$, and it costs $5 or $10 to print.

$$
\\int_0^1 x^2 \\, dx = \\frac{1}{3}
$$

\`\`\`mermaid
graph TD
  Start --> Finish
\`\`\`

\`\`\`sh
echo $HOME $PATH
\`\`\`
`;

const REPO = {
  id: "r1",
  name: "busy",
  owner: "octo",
  fullName: "octo/busy",
  description: "A busy repo",
  language: "Rust",
  stargazersCount: 7,
  forksCount: 3,
  source: "own",
  isFork: false,
  lastActivityAt: "2026-12-07T09:30:00.000Z",
  url: "https://github.com/octo/busy",
  tags: [],
};

const API: Record<string, unknown> = {
  "/api/auth/session": {
    expires: "2999-01-01T00:00:00.000Z",
    user: { id: "u1", name: "Octo Owner", image: "https://avatars.example.com/u1" },
  },
  "/api/pages/dashboard": { initialRepos: [REPO] },
  "/api/projects": [],
  "/api/collections": [],
  "/api/repos/r1/github-info": {
    fullName: "octo/busy",
    stargazersCount: 7,
    forksCount: 3,
    watchersCount: 7,
    subscribersCount: 1,
    openIssuesCount: 0,
    defaultBranch: "main",
    license: null,
    topics: [],
    htmlUrl: "https://github.com/octo/busy",
    cloneUrl: "https://github.com/octo/busy.git",
    owner: { login: "octo" },
  },
  "/api/repos/r1/readme": { content: README },
};

/**
 * A page on the built shell, with its API answered here. `blocked` lists what the policy
 * stopped, and `elsewhere` the requests to other hosts that aren't for an image.
 */
const test = base.extend<{ blocked: string[]; elsewhere: string[] }>({
  blocked: async ({ page }, run) => {
    const blocked: string[] = [];
    await page.exposeFunction("reportBlocked", (what: string) => blocked.push(what));
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        const { reportBlocked } = window as unknown as { reportBlocked(what: string): void };
        reportBlocked(`${event.effectiveDirective}: ${event.blockedURI}`);
      });
    });
    // What a worker tries shows up only in its console.
    page.on("worker", (worker) =>
      worker.on("console", (message) => {
        if (/content security policy/i.test(message.text())) blocked.push(message.text());
      }),
    );
    await run(blocked);
  },
  elsewhere: async ({ page, baseURL }, run) => {
    const elsewhere: string[] = [];
    page.on("request", (request) => {
      const { protocol, origin } = new URL(request.url());
      if (protocol === "data:" || origin === baseURL) return;
      if (request.resourceType() !== "image") elsewhere.push(request.url());
    });
    await page.route(
      (url) => url.origin !== baseURL,
      (route) =>
        route.request().resourceType() === "image"
          ? route.fulfill({ contentType: "image/png", body: PIXEL })
          : route.abort(),
    );
    await page.route("**/api/**", (route) => {
      const { pathname } = new URL(route.request().url());
      return Object.hasOwn(API, pathname)
        ? route.fulfill({ json: API[pathname] })
        : route.fulfill({ status: 404, json: { error: "Not found" } });
    });
    await run(elsewhere);
  },
});

/** Loads a font the page's styles declare, and says whether there was one. */
const loadsFont = (page: Page, family: string) =>
  page.evaluate(async (name) => (await document.fonts.load(`16px "${name}"`)).length > 0, family);

test("the page comes with the policy", async ({ page }) => {
  const response = await page.goto("/login");
  expect(response!.headers()).toMatchObject(securityHeaders());
});

test("a README with an image, maths and a diagram", async ({ page, blocked, elsewhere }) => {
  await page.goto("/");
  await page.getByRole("heading", { name: "busy", exact: true }).click();

  const image = page.getByAltText("Logo", { exact: true });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  // Both formulas are drawn. KaTeX adds a hidden copy for screen readers, which the
  // stylesheet hides.
  await expect(page.locator(".katex")).toHaveCount(2);
  await expect(page.locator(".katex-display")).toBeVisible();
  await expect(page.locator(".katex-mathml").first()).toHaveCSS("position", "absolute");
  await expect(page.locator("svg .node").filter({ hasText: "Finish" })).toBeVisible();

  // The last one is small enough for a bundler to turn into a data: address.
  for (const font of [
    "Orbitron Variable",
    "Rajdhani",
    "Fira Code Variable",
    "KaTeX_Main",
    "KaTeX_Size3",
  ]) {
    expect(await loadsFont(page, font), font).toBe(true);
  }

  expect({ blocked, elsewhere }).toEqual({ blocked: [], elsewhere: [] });
});

test("the editor and its diff view", async ({ page, blocked, elsewhere }) => {
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  await page.goto("/__tests__/file-view-page.html");
  await page.getByRole("button", { name: "Edit" }).click();

  // The type error is found by the TypeScript worker.
  await expect(page.locator(".squiggly-error")).toBeVisible({ timeout: 30_000 });
  // The editor's icons.
  expect(await loadsFont(page, "codicon")).toBe(true);

  await page.locator(".view-lines").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("edited");
  await page.getByRole("button", { name: "Diff" }).click();
  // The editor worker compares the two versions.
  await expect(page.locator(".monaco-diff-editor .line-insert").first()).toBeVisible();

  expect(workers.length).toBeGreaterThan(0);
  expect({ blocked, elsewhere }).toEqual({ blocked: [], elsewhere: [] });
});

test("the About page with the notices of this build", async ({ page, blocked, elsewhere }) => {
  await page.goto("/about");
  const notices = page.getByRole("region", { name: "Third-party notices" });
  await expect(notices.getByText("npm packages in the user interface")).toBeVisible();

  // Thousands of lines, of which the page only draws those in view.
  const size = () => notices.evaluate((region) => region.querySelectorAll("*").length);
  expect(await notices.evaluate((region) => region.scrollHeight)).toBeGreaterThan(50_000);
  expect(await size()).toBeLessThan(200);

  await notices.press("End");
  await expect.poll(() => notices.evaluate((region) => region.scrollTop)).toBeGreaterThan(50_000);
  expect(await size()).toBeLessThan(200);

  expect({ blocked, elsewhere }).toEqual({ blocked: [], elsewhere: [] });
});
