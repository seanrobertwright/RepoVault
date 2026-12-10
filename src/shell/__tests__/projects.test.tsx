import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { drag, layOut } from "./drag";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(() => {
  closeShell();
  vi.restoreAllMocks();
});

const SITE = {
  id: "p1",
  name: "Site",
  description: "The new site",
  isPinned: false,
  isArchived: false,
  repoCount: 2,
  previewRepos: [{ name: "busy", language: "Rust", fullName: "octo/busy" }],
  updatedAt: "2026-12-07T09:30:00.000Z",
};

const member = (name: string, sortOrder: number) => ({
  id: `member-${name}`,
  repoId: `repo-${name}`,
  status: "using",
  notes: null,
  sortOrder,
  repo: {
    id: `repo-${name}`,
    fullName: `octo/${name}`,
    name,
    owner: "octo",
    description: `The ${name} repo`,
    language: "Rust",
    stargazersCount: 7,
    url: `https://github.com/octo/${name}`,
    topics: null,
  },
});

const detail = (projectRepos: object[], project: object = {}) => ({
  project: {
    id: "p1",
    name: "Site",
    description: "The new site",
    repoCount: projectRepos.length,
    updatedAt: "2026-12-07T09:30:00.000Z",
    isArchived: false,
    ...project,
  },
  projectRepos,
  projectCounts: { "repo-busy": 1 },
});

const missing = () => Response.json({ error: "Not found" }, { status: 404 });

/** The repos on the page, in the order they show. */
const shownRepos = () =>
  screen.getAllByText(/^The \w+ repo$/).map((description) => description.textContent);

describe("project list", () => {
  it("shows the projects from its page endpoint, and the archived ones on request", async () => {
    const api = fakeApi({
      "/api/pages/projects": () => Response.json({ initialProjects: [SITE] }),
    });
    openShell("/projects");

    const card = await screen.findByRole("link", { name: /Site.*2 repos/ });
    expect(card).toHaveAttribute("href", "/projects/p1");

    api.answers["/api/projects"] = () =>
      Response.json([SITE, { ...SITE, id: "p2", name: "Old", isArchived: true }]);
    fireEvent.click(screen.getByRole("button", { name: "Show Archived" }));

    expect(await screen.findByRole("link", { name: /Old.*\[Archived\]/ })).toBeVisible();
  });
});

describe("a project", () => {
  it("shows its repos in order, and how many projects each is in", async () => {
    fakeApi({
      "/api/pages/projects/p1": () =>
        Response.json(detail([member("busy", 0), member("quiet", 1)])),
    });
    openShell("/projects/p1");

    expect(await screen.findByRole("heading", { name: "Site" })).toBeVisible();
    expect(shownRepos()).toEqual(["The busy repo", "The quiet repo"]);
    expect(screen.getByText("In 2 projects")).toBeVisible();
  });

  it("shows the not-found page when the user has no such project", async () => {
    fakeApi({ "/api/pages/projects/someone-elses": missing });
    openShell("/projects/someone-elses");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  it("saves a new order when a repo is dragged", async () => {
    const saved = vi.fn();
    fakeApi({
      "/api/pages/projects/p1": () =>
        Response.json(detail([member("busy", 0), member("quiet", 1)])),
      "/api/projects/p1/repos/reorder": (init) => {
        saved(init?.method, JSON.parse(String(init?.body)));
        return Response.json({ success: true });
      },
    });
    openShell("/projects/p1");
    await screen.findByText("The busy repo");
    const handles = screen.getAllByTitle("Drag to reorder");
    const [busy, quiet] = handles.map((handle) => handle.parentElement);
    layOut((element) =>
      element === busy ? { x: 100, y: 100 } : element === quiet ? { x: 300, y: 100 } : undefined,
    );

    await drag(handles[0], { x: 100, y: 100 }, { x: 300, y: 100 });

    expect(saved).toHaveBeenCalledWith("PATCH", { repoIds: ["repo-quiet", "repo-busy"] });
    expect(shownRepos()).toEqual(["The quiet repo", "The busy repo"]);
  });

  it("shows a repo added from the vault without reloading", async () => {
    const api = fakeApi({
      "/api/pages/projects/p1": () => Response.json(detail([member("busy", 0)])),
      "/api/repos": () => Response.json({ repos: [member("quiet", 0).repo] }),
      "/api/projects/p1/repos": () => Response.json({}, { status: 201 }),
    });
    openShell("/projects/p1");
    await screen.findByText("The busy repo");
    api.answers["/api/pages/projects/p1"] = () =>
      Response.json(detail([member("busy", 0), member("quiet", 1)]));
    api.answers["/api/projects"] = () => Response.json([SITE]);

    fireEvent.click(screen.getByRole("button", { name: "Add Repos" }));
    fireEvent.click(await screen.findByRole("button", { name: /octo\/quiet/ }));
    const picker = screen.getByText("Set status for quiet").parentElement!;
    fireEvent.click(within(picker).getByRole("button", { name: /Planned/ }));

    expect(await screen.findByText("The quiet repo")).toBeVisible();
    expect(screen.queryByPlaceholderText("Search your vault...")).toBeNull();
    expect(await screen.findByRole("link", { name: /Projects \(1\)/ })).toBeVisible();
    expect(api.count("GET /api/pages/projects/p1")).toBe(2);
  });

  it("becomes read-only once archived, without reloading, and leaves the sidebar", async () => {
    const api = fakeApi({
      "/api/pages/projects/p1": () => Response.json(detail([member("busy", 0)])),
      "/api/projects/p1": () => Response.json({}),
      "/api/projects": () => Response.json([SITE]),
    });
    openShell("/projects/p1");
    const heading = await screen.findByRole("heading", { name: "Site" });
    expect(await screen.findByRole("link", { name: /Projects \(1\)/ })).toBeVisible();
    api.answers["/api/pages/projects/p1"] = () =>
      Response.json(detail([member("busy", 0)], { isArchived: true }));
    api.answers["/api/projects"] = () => Response.json([]);

    fireEvent.click(within(heading.parentElement!).getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));

    expect(await screen.findByText(/This project is archived/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add Repos" })).toBeNull();
    await waitFor(() => expect(screen.queryByRole("link", { name: /Projects \(1\)/ })).toBeNull());
  });

  it("gives way to another project's page", async () => {
    fakeApi({
      "/api/pages/projects/p1": () => Response.json(detail([member("busy", 0)])),
      "/api/pages/projects/p2": () =>
        Response.json(detail([member("quiet", 0)], { id: "p2", name: "Tool" })),
    });
    const { router } = openShell("/projects/p1");
    await screen.findByRole("heading", { name: "Site" });

    await act(() => router.navigate({ href: "/projects/p2" }));

    expect(await screen.findByRole("heading", { name: "Tool" })).toBeVisible();
    expect(shownRepos()).toEqual(["The quiet repo"]);
  });
});
