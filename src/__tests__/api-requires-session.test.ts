// @vitest-environment node
import { readdirSync } from "node:fs";
import { resolve, sep } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { cleanupUser, ensureReady } from "./helpers/db";

// The route handlers run against the real Auth.js, Prisma adapter and database.
// Only what Next.js gives a running handler is replaced: the request's headers.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const API_DIR = resolve("src/app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const SESSION_COOKIE = "authjs.session-token";

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

/** Every API route file except the sign-in endpoints, which are public. */
const routes = readdirSync(API_DIR, { recursive: true, encoding: "utf8" })
  .map((file) => file.split(sep).join("/"))
  .filter((file) => file.endsWith("/route.ts") && !file.startsWith("auth/"))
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
    vi.stubEnv("AUTH_SECRET", "test-auth-secret");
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
    expect(routes).toContain("repos/route.ts");
    expect(routes).toContain("settings/ai/route.ts");
  });

  it("refuses a request with no session", async () => {
    expect(await notRefused()).toEqual([]);
  }, 120_000);

  it("refuses a session token that is not in the database", async () => {
    expect(await notRefused(`${SESSION_COOKIE}=unknown-token`)).toEqual([]);
  }, 120_000);

  it("refuses every request when Auth.js is misconfigured", async () => {
    vi.stubEnv("AUTH_SECRET", undefined);
    vi.stubEnv("NEXTAUTH_SECRET", undefined);
    expect(await notRefused()).toEqual([]);
  }, 120_000);

  // Auth.js once answered a misconfigured server with an error object instead of
  // null, and the session had no user. Auth.js is replaced here because the
  // installed version no longer does that.
  it.each([
    ["an error in place of the session", { message: "There was a problem" }],
    ["a session with no user", { expires: "2999-01-01T00:00:00.000Z" }],
    [
      "a session whose user has no ID",
      {
        expires: "2999-01-01T00:00:00.000Z",
        accessToken: "gho_token",
        user: { name: "No ID", email: "no-id@test.local", image: null },
      },
    ],
  ])("refuses %s", async (_case, session) => {
    vi.doMock("next-auth", () => ({
      default: () => ({ handlers: {}, auth: async () => session }),
    }));
    try {
      expect(await notRefused()).toEqual([]);
    } finally {
      vi.doUnmock("next-auth");
    }
  }, 120_000);

  it("refuses an expired session and accepts a current one", async () => {
    const file = "settings/ai/usage/route.ts";
    const { GET } = (await import(resolve(API_DIR, file))) as { GET: Handler };
    const user = await prisma.user.create({ data: { name: "Session owner" } });
    const status = async (token: string) =>
      (await call(file, "GET", GET, `${SESSION_COOKIE}=${token}`)).status;
    try {
      for (const [name, offset] of [["expired", -60_000], ["current", 60_000]] as const) {
        await prisma.session.create({
          data: {
            sessionToken: `${user.id}-${name}`,
            userId: user.id,
            expires: new Date(Date.now() + offset),
          },
        });
      }
      expect(await status(`${user.id}-expired`)).toBe(401);
      expect(await status(`${user.id}-current`)).toBe(200);
    } finally {
      await cleanupUser(user.id);
    }
  });
});
