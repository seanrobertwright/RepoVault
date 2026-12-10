// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";

// GitHub answers a download with a redirect to a signed address on another site, and
// a request for a renamed repo with a redirect to the repo's new address.
// The handlers run against the real Auth.js session and database. Replaced here are
// the headers Next.js gives a running handler, GitHub and that other site.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const SIGNED_URL = "https://storage.test/download?signature=abc";

let userId: string;
let requests: { url: string; authorization: string | null }[];
let stored: () => Response;

function get(path: string) {
  return new NextRequest(`http://localhost:6809/api/github/actions/${path}`, {
    headers: incoming.headers,
  });
}

describe("GitHub Actions requests that GitHub redirects", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv("AUTH_SECRET", "test-auth-secret");
    vi.stubEnv("AUTH_URL", undefined);
    vi.stubEnv("NEXTAUTH_URL", undefined);
    requests = [];
    stored = () => new Response("one\ntwo\nthree");
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      requests.push({ url, authorization: new Headers(init?.headers).get("authorization") });
      return url === SIGNED_URL
        ? stored()
        : new Response(null, { status: 302, headers: { location: SIGNED_URL } });
    });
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

  it("reads a job's log without sending the token to the other site", async () => {
    const { GET } = await import("../jobs/[jobId]/logs/route");
    const response = await GET(get("jobs/7/logs?owner=octo&repo=hello&tail=2"));

    expect(await response.json()).toEqual({ content: "two\nthree", totalLines: 3 });
    expect(requests).toEqual([
      {
        url: "https://api.github.com/repos/octo/hello/actions/jobs/7/logs",
        authorization: "token gho_owner",
      },
      { url: SIGNED_URL, authorization: null },
    ]);
  });

  it("reports an error when the other site refuses the log", async () => {
    stored = () => new Response("<Error>Expired</Error>", { status: 403 });
    const { GET } = await import("../jobs/[jobId]/logs/route");
    const response = await GET(get("jobs/7/logs?owner=octo&repo=hello"));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Couldn't download the job log" });
  });

  it("returns an artifact's signed address without downloading it", async () => {
    const { GET } = await import("../artifacts/[artifactId]/route");
    const response = await GET(get("artifacts/9?owner=octo&repo=hello"));

    expect(await response.json()).toEqual({ downloadUrl: SIGNED_URL });
    expect(requests).toEqual([
      {
        url: "https://api.github.com/repos/octo/hello/actions/artifacts/9/zip",
        authorization: "token gho_owner",
      },
    ]);
  });

  it.each([
    [307, "sends a write again to a renamed repo's new address", 200, 2],
    [301, "does not repeat a write when GitHub's answer doesn't allow it", 500, 1],
  ])("on a %i, %s", async (redirect, _behaviour, status, sent) => {
    const moved = "https://api.github.com/repositories/1/actions/workflows/3/dispatches";
    const writes: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      writes.push([init?.method, JSON.parse(String(init?.body))]);
      return url === moved
        ? new Response(null, { status: 204 })
        : new Response(null, { status: redirect, headers: { location: moved } });
    });
    const { POST } = await import("../dispatch/route");
    const response = await POST(
      new NextRequest("http://localhost:6809/api/github/actions/dispatch", {
        method: "POST",
        headers: incoming.headers,
        body: JSON.stringify({ owner: "octo", repo: "hello", workflow_id: 3, ref: "main" }),
      }),
    );

    expect(response.status).toBe(status);
    expect(writes).toEqual(Array(sent).fill(["POST", { ref: "main", inputs: {} }]));
  });
});
