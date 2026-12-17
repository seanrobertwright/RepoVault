import { expect, inject, it } from "vitest";
import { originHeader } from "./harness/browser";

// How the server that answers the API also serves the built UI.

// Next.js serves the UI until the Rust server does (#88).
const { next: baseUrl } = inject("contract").servers;

const send = async (path: string, init?: RequestInit) => {
  const headers = new Headers(originHeader(init?.method ?? "GET", baseUrl));
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
  const response = await fetch(baseUrl + path, { redirect: "manual", ...init, headers });
  return { status: response.status, headers: response.headers, body: await response.text() };
};

const PAGE = '<div id="root"></div>';

/** The script that the page starts from. Its name holds a hash of its content. */
async function hashedFile() {
  const { body } = await send("/");
  return body.match(/src="(\/assets\/[^"]+\.js)"/)![1];
}

it.each([
  "/",
  "/index.html",
  "/login",
  "/repos?sort=stars",
  "/rust-lang/rust/blob/main/README.md",
  "/octo/busy/blob/main/a%20%23100%25.md",
  "/assets",
  "/assets/gone-Bmlpm47e.js",
  "/apis",
  "/..%2fpackage.json",
  "/..%5cpackage.json",
  "/assets/..%2f..%2fpackage.json",
])("answers %s with the page, which is never cached", async (path) => {
  const { status, headers, body } = await send(path);

  expect(status).toBe(200);
  expect(body).toContain(PAGE);
  expect(headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(headers.get("cache-control")).toBe("no-store");
});

it("lets browsers keep a file with a hash in its name for a year", async () => {
  const { status, headers, body } = await send(await hashedFile());

  expect(status).toBe(200);
  expect(body).not.toContain(PAGE);
  expect(headers.get("content-type")).toMatch(/^text\/javascript\b/);
  expect(headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
});

it.each([
  ["/RepoVault-Transparent.svg", "image/svg+xml"],
  ["/logo.png", "image/png"],
  ["/favicon.ico", "image/x-icon"],
  ["/licenses/fonts/orbitron.txt", "text/plain"],
  // The build writes this one. The rest come from public/.
  ["/third-party-notices.txt", "text/plain"],
])("makes browsers check whether %s is still current", async (path, type) => {
  const { status, headers } = await send(path);

  expect(status).toBe(200);
  expect(headers.get("content-type")).toContain(type);
  expect(headers.get("cache-control")).toMatch(/^(no-cache|public, max-age=0)$/);
});

it.each([
  ["GET", "/api"],
  ["GET", "/api/unknown"],
  ["POST", "/api/unknown/deeper"],
  ["PUT", "/api/unknown"],
  ["PATCH", "/api/unknown"],
  ["DELETE", "/api/unknown"],
])("finds nothing at %s %s", async (method, path) => {
  const { status, headers, body } = await send(path, { method });

  expect(status).toBe(404);
  expect(headers.get("content-type")).toMatch(/^application\/json\b/);
  expect(JSON.parse(body)).toEqual({ error: "Not found" });
});

it("only answers GET at the addresses of the UI", async () => {
  expect((await send("/repos", { method: "POST" })).status).toBe(405);
});

it("sends the security headers with the page, its files and the API", async () => {
  for (const path of ["/", await hashedFile(), "/api/unknown", "/api/tags"]) {
    const { headers } = await send(path);
    expect(Object.fromEntries(headers), path).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
    });
    const rules = headers.get("content-security-policy")!.split("; ");
    expect(rules, path).toEqual(
      expect.arrayContaining([
        "default-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        // Nothing inline but the script with this hash, and nothing from another site.
        expect.stringMatching(/^script-src 'self' 'sha256-[^' ]+'$/),
      ]),
    );
  }
});
