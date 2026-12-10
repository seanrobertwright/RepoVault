// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";

// The handler runs against the real Auth.js session and database. Replaced here are
// the headers Next.js gives a running handler, and GitHub.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const RUN_JOBS = "https://api.github.com/repos/octo/hello/actions/runs/5/jobs";

let userId: string;

describe("GET /api/github/actions/runs/[runId]/jobs", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv("AUTH_SECRET", "test-auth-secret");
    vi.stubEnv("AUTH_URL", undefined);
    vi.stubEnv("NEXTAUTH_URL", undefined);
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation(() => {});
    }
    await ensureReady();
    ({ userId, headers: incoming.headers } = await signIn("gho_owner"));
  });

  afterEach(async () => {
    await cleanupUser(userId);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns the jobs from every page GitHub has, in order", async () => {
    const first = { id: 11, name: "build", conclusion: "success" };
    const last = { id: 12, name: "test", conclusion: "failure" };
    vi.stubGlobal("fetch", async (input: string) => {
      const url = new URL(input);
      expect(url.origin + url.pathname).toBe(RUN_JOBS);
      const response =
        url.searchParams.get("page") === "2"
          ? Response.json({ total_count: 2, jobs: [last] })
          : Response.json(
              { total_count: 2, jobs: [first] },
              { headers: { link: `<${RUN_JOBS}?per_page=100&page=2>; rel="next"` } },
            );
      // Octokit reads the address, which a Response only has when it came from a real fetch.
      return Object.defineProperty(response, "url", { value: input });
    });

    const { GET } = await import("../runs/[runId]/jobs/route");
    const response = await GET(
      new NextRequest(
        "http://localhost:6809/api/github/actions/runs/5/jobs?owner=octo&repo=hello",
        { headers: incoming.headers },
      ),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ total_count: 2, jobs: [first, last] });
  });
});
