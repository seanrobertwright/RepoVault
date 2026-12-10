// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { signIn } from "@/__tests__/helpers/session";
import { GET } from "../route";

const incoming = vi.hoisted(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

let userId: string;

beforeAll(async () => {
  await ensureReady();
  ({ userId, headers: incoming.headers } = await signIn("token"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string) =>
    url === "https://api.github.com/repos/octo/busy"
      ? Response.json({ full_name: "octo/busy", owner: { login: "octo" }, fork: false, default_branch: "trunk" })
      : Response.json({ message: "Not Found" }, { status: 404 }),
  );
});

afterAll(async () => {
  await cleanupUser(userId);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("names the default branch of a repo that is not a fork", async () => {
  const response = await GET(
    new NextRequest("http://localhost:6809/api/github/repo?fullName=octo%2Fbusy"),
  );

  expect(await response.json()).toMatchObject({ isFork: false, defaultBranch: "trunk" });
});
