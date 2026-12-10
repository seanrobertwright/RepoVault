// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as projectRoute from "@/app/api/projects/[id]/route";
import { POST } from "@/app/api/projects/[id]/repos/route";
import { prisma } from "@/lib/prisma";
import {
  answer,
  removeUsers,
  savedData,
  saveRepo,
  saveRepoWithPrivateData,
  signInTwoUsers,
  type TestUser,
} from "../helpers/two-users";

const incoming = vi.hoisted(() => {
  // Auth.js reads its secret when it is imported.
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  return { headers: new Headers() };
});
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const add = async (projectId: string, json: object) =>
  answer(
    await POST(
      new NextRequest("http://localhost:6809/api", { method: "POST", body: JSON.stringify(json) }),
      at(projectId),
    ),
  );

describe("projects of two users", () => {
  let ada: TestUser;
  let bob: TestUser;
  /** GitHub's answer about any repo, for the signed-in user's token. */
  const github = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

  beforeEach(async () => {
    ({ ada, bob } = await signInTwoUsers());
    incoming.headers = ada.headers;
    github.mockReset();
    vi.stubGlobal("fetch", github);
  });

  afterEach(async () => {
    await removeUsers(ada, bob);
    vi.unstubAllGlobals();
  });

  const createProject = ({ userId }: TestUser, name: string, repoIds: string[] = []) =>
    prisma.project.create({
      data: {
        name,
        userId,
        projectRepos: { create: repoIds.map((repoId) => ({ repoId, status: "using" })) },
      },
    });

  it("refuses another user's repo ID as one that doesn't exist, and changes nothing", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const adasRepo = await saveRepo(ada, "alpha");
    const project = await createProject(ada, "Mine");
    const before = [await savedData(ada), await savedData(bob)];
    const notFound = { status: 404, body: { error: "Repo not found" } };

    for (const repoId of [bobsRepo.id, "missing"]) {
      expect(await add(project.id, { repoId, status: "using" })).toEqual(notFound);
      expect(
        await add(project.id, {
          repos: [
            { repoFullName: "acme/new", status: "using" },
            { repoId: adasRepo.id, status: "using" },
            { repoId, status: "using" },
          ],
        }),
      ).toEqual(notFound);
    }

    expect([await savedData(ada), await savedData(bob)]).toEqual(before);
    expect(github).not.toHaveBeenCalled();
  });

  it("adds the user's own repos by ID and by full name", async () => {
    const first = await saveRepo(ada, "alpha");
    const second = await saveRepo(ada, "beta");
    const project = await createProject(ada, "Mine");

    const { status } = await add(project.id, {
      repos: [
        { repoId: first.id, status: "using" },
        { repoFullName: second.fullName, status: "planned" },
      ],
    });

    expect(status).toBe(201);
    expect((await savedData(ada)).projects[0].projectRepos).toEqual([
      expect.objectContaining({ repoId: first.id, status: "using" }),
      expect.objectContaining({ repoId: second.id, status: "planned" }),
    ]);
    expect(github).not.toHaveBeenCalled();
  });

  it("adds a repo that another user saved first by its full name, once GitHub shows it to the caller", async () => {
    const { repo: bobsRepo } = await saveRepoWithPrivateData(bob, "gamma");
    const project = await createProject(ada, "Mine");
    const before = await savedData(bob);
    const entry = { repoFullName: "acme/gamma", status: "using" };

    github.mockResolvedValue(Response.json({ message: "Not Found" }, { status: 404 }));
    expect((await add(project.id, entry)).status).toBe(400);
    expect((await savedData(ada)).projects[0].projectRepos).toEqual([]);

    github.mockResolvedValue(
      Response.json({ id: bobsRepo.githubId, name: "gamma", full_name: "acme/gamma" }),
    );
    const { status, body } = await add(project.id, entry);

    expect(status).toBe(201);
    expect(body).toMatchObject({ projectId: project.id, repoId: bobsRepo.id, status: "using" });
    const [repo] = (await savedData(bob)).repos;
    expect({ ...repo, projectRepos: [] }).toEqual(before.repos[0]);
    expect(github.mock.calls.map(([url]) => url)).toEqual([
      "https://api.github.com/repos/acme/gamma",
      "https://api.github.com/repos/acme/gamma",
    ]);
  });

  it("counts only the user's own projects that hold a repo", async () => {
    const { repo } = await saveRepoWithPrivateData(bob, "gamma");
    await createProject(bob, "Bob's first", [repo.id]);
    await createProject(bob, "Bob's second", [repo.id]);
    const project = await createProject(ada, "Mine", [repo.id]);
    await createProject(ada, "Also mine", [repo.id]);

    const { body } = await answer(
      await projectRoute.GET(new NextRequest("http://localhost:6809/api"), at(project.id)),
    );

    expect(body.projectCounts).toEqual({ [repo.id]: 1 });
  });
});
