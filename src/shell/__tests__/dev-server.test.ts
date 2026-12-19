// @vitest-environment node
import { createServer as createHttpServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
// @ts-expect-error jsdom has no type declarations here
import { JSDOM } from "jsdom";
import { createServer, loadConfigFromFile, type ProxyOptions, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUST_DEV_PORT } from "../../../scripts/dev/rust-port.mjs";

// Runs the real development server, with a small server in place of the Rust server.
let rust: Server;
let vite: ViteDevServer;
let origin: string;
/** The reply that "/api/stream" is sending. */
let streaming: ServerResponse;

/** A server that answers with its name, the address it got and the Host header. */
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
  rust = fakeBackend("rust");
  const fakes: Record<string, string> = {
    [`http://localhost:${RUST_DEV_PORT}`]: await listen(rust),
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
  // The streamed reply's connection may still be open, which `close` would wait for.
  rust.closeAllConnections();
  await new Promise((done) => rust.close(done));
  // Closing Vite can take longer than the default 10 s on a busy machine, as starting it can.
}, 60_000);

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
  it("passes API requests to the Rust server as requests to the one origin", async () => {
    const response = await fetch(`${origin}/api/auth/session?x=1`);

    expect(await response.json()).toEqual({
      backend: "rust",
      url: "/api/auth/session?x=1",
      host: new URL(origin).host,
    });
    expect(response.headers.get("set-cookie")).toContain("repovault_session=abc");
  });

  it.each([
    "/api/auth/callback/github?code=1",
    "/healthz",
    "/api/tags?id=1",
    "/api/repos/r1/tags",
    "/api/chat/s1/messages/stream",
    "/api/classify/repo/acme/alpha",
    // Addresses that no handler has. The Rust server answers them with a 404.
    "/api/chatter",
    "/api/unknown/deeper?x=1",
  ])("sends %s to the Rust server", async (path) => {
    const response = await fetch(`${origin}${path}`);
    expect(await response.json()).toMatchObject({ backend: "rust", url: path });
  });

  it("passes a streamed reply on as it arrives, and tells the server when the user cancels", async () => {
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
