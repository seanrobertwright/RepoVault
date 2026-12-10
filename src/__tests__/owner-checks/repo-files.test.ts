// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getContents } from "@/app/api/repos/[id]/contents/route";
import { GET as getReadme } from "@/app/api/repos/[id]/readme/route";
import {
  answer,
  removeUsers,
  saveRepo,
  signInTwoUsers,
  type TestUser,
} from "../helpers/two-users";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

describe.each([
  ["readme", getReadme],
  ["contents", getContents],
])("GET /api/repos/[id]/%s", (_name, handler) => {
  let ada: TestUser;
  let bob: TestUser;
  const github = vi.fn<(url: string) => Promise<Response>>();
  const get = async (id: string) =>
    answer(
      await handler(new NextRequest("http://localhost:6809/api"), { params: Promise.resolve({ id }) }),
    );

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
    github.mockReset();
    github.mockImplementation(async () => Response.json({ name: "README.md", path: "README.md" }));
    vi.stubGlobal("fetch", github);
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
    vi.unstubAllGlobals();
  });

  it("answers for another user's repo as for one that doesn't exist, without asking GitHub", async () => {
    const bobsRepo = await saveRepo(bob, "gamma");

    for (const id of [bobsRepo.id, "missing"]) {
      expect(await get(id)).toEqual({ status: 404, body: { error: "Repo not found" } });
    }

    expect(github).not.toHaveBeenCalled();
  });

  it("refuses a malformed GitHub name without asking GitHub", async () => {
    for (const id of ["github:", "github:acme", "github:/gamma", "github:acme/gamma/extra"]) {
      expect(await get(id)).toEqual({ status: 400, body: { error: "Invalid repository identifier" } });
    }

    expect(github).not.toHaveBeenCalled();
  });

  it("still reads the user's own repo, and any repo by its GitHub name", async () => {
    const adasRepo = await saveRepo(ada, "alpha");

    expect((await get(adasRepo.id)).status).toBe(200);
    expect((await get("github:acme/gamma")).status).toBe(200);
    expect(github.mock.calls.map(([url]) => url)).toEqual([
      expect.stringContaining("/repos/acme/alpha/"),
      expect.stringContaining("/repos/acme/gamma/"),
    ]);
  });
});
