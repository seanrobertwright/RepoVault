// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";

// The handler runs against the real Auth.js, database and GitHub client. Only what
// Next.js gives a running handler and GitHub itself are replaced.
const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

let userId: string;

beforeAll(async () => {
  await ensureReady();
  const ada = await signIn("token-ada");
  userId = ada.userId;
  incoming.headers = ada.headers;
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterAll(async () => {
  await cleanupUser(userId);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const issue = (number: number) => ({ number, title: `Issue ${number}` });
const pullRequest = (number: number) => ({ ...issue(number), pull_request: { url: "" } });

async function listIssues(fromGitHub: object[]) {
  vi.stubGlobal("fetch", async () => Response.json(fromGitHub));
  const { GET } = await import("../route");
  const response = await GET(
    new NextRequest("http://localhost:6809/api/github/issues?owner=octo&repo=busy&per_page=3"),
  );
  return response.json();
}

describe("GET /api/github/issues", () => {
  // GitHub counts pull requests as issues, and the page leaves them out.
  it("has more after a full page from GitHub, even when some of it were pull requests", async () => {
    expect(await listIssues([issue(1), pullRequest(2), issue(3)])).toEqual({
      items: [issue(1), issue(3)],
      hasMore: true,
    });
  });

  it("has no more after a page that GitHub could not fill", async () => {
    expect(await listIssues([issue(1), pullRequest(2)])).toEqual({
      items: [issue(1)],
      hasMore: false,
    });
  });
});
