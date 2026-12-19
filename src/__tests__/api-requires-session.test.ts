// @vitest-environment node
import { readdirSync } from "node:fs";
import { resolve, sep } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { cleanupUser, ensureReady } from "./helpers/db";
import { SESSION_COOKIE, storeSession } from "./helpers/session";

// The route handlers run against the real session table and database.
// Only what Next.js gives a running handler is replaced: the request's headers.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const API_DIR = resolve("src/app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

/** Every API route file. Sign-in is in the Rust backend. */
const routes = readdirSync(API_DIR, { recursive: true, encoding: "utf8" })
  .map((file) => file.split(sep).join("/"))
  .filter((file) => file.endsWith("/route.ts"))
  .sort();

async function call(file: string, method: string, handler: Handler, cookie?: string) {
  const params: Record<string, string> = {};
  const path = file.replace(/\/route\.ts$/, "").replace(/\[(\w+)\]/g, (_match, name) => {
    params[name] = "1";
    return "1";
  });
  const headers = new Headers({ host: "localhost:6809", "x-forwarded-proto": "http" });
  if (cookie) headers.set("cookie", cookie);
  incoming.headers = headers;
  const request = new NextRequest(`http://localhost:6809/api/${path}`, {
    method,
    headers,
    body: method === "GET" ? undefined : "{}",
  });
  return handler(request, { params: Promise.resolve(params) });
}

/** The handlers that answered anything but 401, as "METHOD route: status". */
async function notRefused(cookie?: string) {
  const answers: string[] = [];
  for (const file of routes) {
    const route = (await import(resolve(API_DIR, file))) as Record<string, Handler | undefined>;
    for (const method of METHODS) {
      const handler = route[method];
      if (!handler) continue;
      const { status } = await call(file, method, handler, cookie);
      if (status !== 401) answers.push(`${method} ${file}: ${status}`);
    }
  }
  return answers;
}

describe("API routes without a valid session", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("fetch", async () => {
      throw new Error("A refused request must not reach the network.");
    });
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation(() => {});
    }
    await ensureReady();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("finds the API routes", () => {
    expect(routes).toContain("classify/repo/[owner]/[name]/route.ts");
    expect(routes).toContain("trending/route.ts");
  });

  it("refuses a request with no session", async () => {
    expect(await notRefused()).toEqual([]);
  }, 120_000);

  it("refuses a session token that is not in the database", async () => {
    expect(await notRefused(`${SESSION_COOKIE}=unknown-token`)).toEqual([]);
  }, 120_000);

  it("refuses a cookie of another name, as Auth.js named its own", async () => {
    const user = await prisma.user.create({ data: { name: "Old cookie" } });
    try {
      const cookie = (await storeSession(user.id)).replace(SESSION_COOKIE, "authjs.session-token");
      expect(await notRefused(cookie)).toEqual([]);
    } finally {
      await cleanupUser(user.id);
    }
  }, 120_000);

  it("refuses an expired session and accepts a current one", async () => {
    // Answers without the network: a current session gets past sign-in to the repo the
    // user hasn't saved.
    const file = "classify/repo/[owner]/[name]/route.ts";
    const { POST } = (await import(resolve(API_DIR, file))) as { POST: Handler };
    const user = await prisma.user.create({ data: { name: "Session owner" } });
    const status = async (offset: number) => {
      const cookie = await storeSession(user.id, new Date(Date.now() + offset));
      return (await call(file, "POST", POST, cookie)).status;
    };
    try {
      expect(await status(-60_000)).toBe(401);
      expect(await status(60_000)).toBe(404);
    } finally {
      await cleanupUser(user.id);
    }
  });
});
