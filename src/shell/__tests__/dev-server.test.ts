// @vitest-environment node
import { createServer as createHttpServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
// @ts-expect-error jsdom has no type declarations here
import { JSDOM } from "jsdom";
import { createServer, loadConfigFromFile, type ProxyOptions, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import backends from "../../../backends.json";

// Runs the real development server, with a small server in place of each backend.
let next: Server;
let rust: Server;
let vite: ViteDevServer;
let origin: string;
/** The reply that "/api/stream" is sending. */
let streaming: ServerResponse;

/** A backend that answers with its name, the address it got and the Host header. */
function fakeBackend(name: string) {
  return createHttpServer((request, response) => {
    if (request.url === "/api/stream") {
      streaming = response;
      response.writeHead(200, { "content-type": "text/event-stream" }).write("first");
      return;
    }
    response.setHeader("set-cookie", "repovault_session=abc; Path=/; HttpOnly");
    response.end(JSON.stringify({ backend: name, url: request.url, host: request.headers.host }));
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeAll(async () => {
  next = fakeBackend("next");
  rust = fakeBackend("rust");
  const fakes: Record<string, string> = {
    [`http://localhost:${backends.devPorts.next}`]: await listen(next),
    [`http://localhost:${backends.devPorts.rust}`]: await listen(rust),
  };

  const loaded = await loadConfigFromFile(
    { command: "serve", mode: "development" },
    resolve("vite.config.mts"),
  );
  const { config } = loaded!;
  const proxy = Object.fromEntries(
    Object.entries(config.server?.proxy ?? {}).map(([path, options]) => {
      const { target, ...rest } = options as ProxyOptions;
      return [path, { ...rest, target: fakes[String(target)] }];
    }),
  );
  vite = await createServer({
    ...config,
    configFile: false,
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
    server: { ...config.server, host: "127.0.0.1", port: 0, strictPort: false, proxy },
  });
  await vite.listen();
  origin = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`;
}, 60_000);

afterAll(async () => {
  await vite?.close();
  await new Promise((done) => next.close(done));
  await new Promise((done) => rust.close(done));
});

/** Runs the page's inline scripts in a browser window, without the app itself. */
async function openPage(stored: Record<string, string>): Promise<Document> {
  const html = await (await fetch(`${origin}/repos`, { headers: { accept: "text/html" } })).text();
  const { window } = new JSDOM(html, {
    url: origin,
    runScripts: "dangerously",
    beforeParse: ({ localStorage }: Window) => {
      for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
    },
  });
  return window.document;
}

describe("development server", () => {
  it("passes API requests to their backend as requests to the one origin", async () => {
    const response = await fetch(`${origin}/api/auth/session?x=1`);

    expect(await response.json()).toEqual({
      backend: "rust",
      url: "/api/auth/session?x=1",
      host: new URL(origin).host,
    });
    expect(response.headers.get("set-cookie")).toContain("repovault_session=abc");
  });

  it.each([
    ["/api/auth/callback/github?code=1", "rust"],
    ["/healthz", "rust"],
    ["/api/tags?id=1", "rust"],
    ["/api/repos/r1/tags", "rust"],
    ["/api/collections/c1/repos?repoId=r1", "rust"],
    ["/api/pages/collections/c1", "rust"],
    ["/api/repos/r1/collections", "rust"],
    ["/api/sync/repo/acme/alpha/graph", "rust"],
    ["/api/pages/viewer/graph?owner=acme&repo=alpha", "rust"],
    ["/api/sync/repo/acme/alpha", "rust"],
    ["/api/sync/repo/acme/alpha/status", "rust"],
    ["/api/settings/ai", "rust"],
    ["/api/settings/ai/usage?startDate=2026-01-01", "rust"],
    ["/api/settings/instance", "rust"],
    ["/api/ai/spend", "rust"],
    ["/api/ai/chat", "rust"],
    ["/api/settings/sync", "rust"],
    ["/api/ai/search", "rust"],
    ["/api/ai/cli-status?refresh=true", "rust"],
    ["/api/settings/sync-more", "next"],
    ["/api/github/repo?fullName=acme%2Fgadget", "rust"],
    ["/api/github/commits/c0ffee?owner=acme&repo=gadget", "rust"],
    ["/api/search?endpoint=code&q=x", "rust"],
    ["/api/pages/viewer/file?owner=acme&repo=gadget&branch=main", "rust"],
    ["/api/security/reports?sort=best", "rust"],
    ["/api/security/reports/rep1/status", "rust"],
    ["/api/security/scan-local-skills", "rust"],
    ["/api/security/reports/rep1/findings/0", "rust"],
    ["/api/security/reports/rep1/sign-off", "rust"],
    ["/api/security/reviews", "next"],
    ["/api/security/reports/rep1/export?format=md", "rust"],
    ["/api/github/notifications/13942424151/read", "rust"],
    ["/api/github/notificationsettings", "next"],
    ["/api/user-vault?login=grace", "rust"],
    ["/api/github/users/grace/contributions", "rust"],
    ["/api/import/following", "rust"],
    ["/api/import/releases", "rust"],
    ["/api/imports", "next"],
    ["/api/github/security?owner=acme&repo=gadget", "rust"],
    ["/api/github/actions/runs/5/jobs?owner=acme&repo=gadget", "rust"],
    ["/api/github/repos/settings?owner=acme&repo=gadget", "rust"],
    ["/api/github/labels?owner=acme&repo=gadget", "rust"],
    ["/api/github/issues/12/comments?owner=acme&repo=gadget", "rust"],
    ["/api/github/milestones?owner=acme&repo=gadget", "rust"],
    ["/api/github/pulls/12?owner=acme&repo=gadget", "rust"],
    ["/api/pages/viewer/graph?owner=acme&repo=gadget", "rust"],
    ["/api/github/repos/contents", "rust"],
    ["/api/github/star?fullName=acme%2Fgadget", "rust"],
    ["/api/github/sync-fork", "rust"],
    ["/api/github/repos/topics?owner=acme&repo=gadget", "next"],
    ["/api/github/starred", "next"],
    ["/api/pages/projects", "rust"],
    ["/api/projects/p1/repos/reorder", "rust"],
    ["/api/compare/c1", "rust"],
    ["/api/pages/compare", "rust"],
    ["/api/github/projects?owner=acme&repo=gadget", "rust"],
    ["/api/repos?limit=9999", "rust"],
    ["/api/repos/r1/readme", "rust"],
    ["/api/pages/dashboard", "rust"],
    ["/api/repos/import-single", "rust"],
    ["/api/github/pulls/12/reviews/submit?owner=acme&repo=gadget", "rust"],
    ["/api/pages/viewer/new-pull-request?owner=acme&repo=gadget", "rust"],
    ["/api/chat", "rust"],
    ["/api/chat/s1/messages/stream", "rust"],
    ["/api/pages/scout", "rust"],
    ["/api/chatter", "next"],
    ["/api/trending?window=week&refresh=true", "rust"],
    ["/api/trendingtopics", "next"],
    ["/api/tagsets", "next"],
    ["/api/authors", "next"],
    ["/api/classify/repo/acme/alpha", "rust"],
    ["/api/classifications", "next"],
  ])("sends %s to the backend that backends.json names", async (path, backend) => {
    const response = await fetch(`${origin}${path}`);
    expect(await response.json()).toMatchObject({ backend, url: path });
  });

  it("names every backend's port", () => {
    expect(new Set(backends.routes.map(({ backend }) => backend))).toEqual(
      new Set(Object.keys(backends.devPorts)),
    );
  });

  it("passes a streamed reply on as it arrives, and tells Next.js when the user cancels", async () => {
    const cancel = new AbortController();
    const response = await fetch(`${origin}/api/stream`, { method: "POST", signal: cancel.signal });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();

    expect((await reader.read()).value).toBe("first");
    streaming.write("second");
    expect((await reader.read()).value).toBe("second");

    const closed = new Promise((resolve) => streaming.once("close", resolve));
    cancel.abort();
    await closed;
    expect(streaming.writableFinished).toBe(false);
  });

  it("serves the app at any other address", async () => {
    const page = await openPage({});

    expect(page.title).toBe("RepoVault");
    expect(page.getElementById("root")).not.toBeNull();
  });

  it("does not serve files from outside the app's source", async () => {
    const file = resolve("package.json").replaceAll("\\", "/");
    const response = await fetch(`${origin}/@fs/${file.replace(/^\//, "")}`);

    expect(response.status).toBe(403);
  });

  it.each([
    [{}, "tron", "light"],
    [{ "thegridcn-theme": "ares", "thegridcn-glow": "heavy" }, "ares", "heavy"],
  ])("applies the stored theme %j before the app starts", async (stored, theme, glow) => {
    const { documentElement } = await openPage(stored);

    expect(documentElement.dataset).toMatchObject({ theme, glow });
  });
});
