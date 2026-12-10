import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell, REPO } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const QUIET = { ...REPO, id: "r2", name: "quiet", fullName: "octo/quiet", description: "A quiet repo" };

const DETAIL = {
  repo: {
    id: "r1",
    name: "busy",
    owner: "octo",
    fullName: "octo/busy",
    description: "A busy repo",
    url: "https://github.com/octo/busy",
    homepage: null,
    language: "Rust",
    stargazersCount: 7,
    forksCount: 3,
    openIssuesCount: 2,
    isArchived: false,
    isFork: false,
    parentFullName: null,
    behindBy: null,
    source: "own",
    lastActivityAt: "2026-12-07T09:30:00.000Z",
    latestRelease: null,
    latestReleaseAt: null,
    notes: "Read the docs first",
    tags: [{ id: "t1", name: "rust", color: "#ff8800" }],
    collections: [],
  },
  availableTags: [{ id: "t1", name: "rust", color: "#ff8800" }],
  availableCollections: [],
};

const missing = () => Response.json({ error: "Not found" }, { status: 404 });

describe("All Repos", () => {
  it("lists the repos from its page endpoint, and filters them", async () => {
    const api = fakeApi({ "/api/pages/repos": () => Response.json({ repos: [REPO, QUIET] }) });
    openShell("/repos");

    expect(await screen.findByRole("heading", { name: "All Repositories" })).toBeVisible();
    expect(screen.getByText("2 repos in your vault")).toBeVisible();
    expect(api.count("GET /api/pages/repos")).toBe(1);

    fireEvent.change(screen.getByPlaceholderText(/search/i), { target: { value: "quiet" } });
    await waitFor(() => expect(screen.queryByText("A busy repo")).toBeNull());
    expect(screen.getByText("A quiet repo")).toBeVisible();
  });
});

describe("a saved repo", () => {
  it("shows its details, notes and tags", async () => {
    fakeApi({ "/api/pages/repos/r1": () => Response.json(DETAIL) });
    openShell("/repos/r1");

    expect(await screen.findByRole("heading", { name: "busy" })).toBeVisible();
    expect(screen.getByDisplayValue("Read the docs first")).toBeVisible();
    expect(screen.getByText("rust")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Dashboard" })).toHaveAttribute("href", "/");
  });

  it("shows the not-found page, inside the layout, when the user has no such repo", async () => {
    fakeApi({ "/api/pages/repos/someone-elses": missing });
    openShell("/repos/someone-elses");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(screen.getByRole("link", { name: "AI Scout" })).toBeVisible();
    expect(address()).toBe("/repos/someone-elses");
  });

  it("shows the not-found page for an ID that is not one", async () => {
    const api = fakeApi();
    openShell("/repos/a%2Fb%3Fc");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(api.count("GET /api/pages/repos/a%2Fb%3Fc")).toBe(1);
  });

  it("sends a signed-out user to the login page and back", async () => {
    fakeApi({
      "/api/pages/repos/r1": () => Response.json({ error: "Unauthorized" }, { status: 401 }),
    });
    openShell("/repos/r1");

    await waitFor(() => expect(address()).toBe("/login?callbackUrl=%2Frepos%2Fr1"));
  });

  it("adds a new tag without reloading, keeping notes that are not saved yet", async () => {
    const api = fakeApi({
      "/api/pages/repos/r1": () => Response.json(DETAIL),
      "/api/tags": () => Response.json({ id: "t2", name: "parser", color: "#00f0ff" }, { status: 201 }),
      "/api/repos/r1/tags": () => Response.json({}, { status: 201 }),
    });
    openShell("/repos/r1");
    fireEvent.change(await screen.findByDisplayValue("Read the docs first"), {
      target: { value: "Half a thought" },
    });
    // What the server has once the tag is saved, including one added on another device.
    const tags = [...DETAIL.repo.tags, { id: "t2", name: "parser", color: "#00f0ff" }, { id: "t3", name: "cli", color: "#00ff00" }];
    api.answers["/api/pages/repos/r1"] = () =>
      Response.json({ ...DETAIL, repo: { ...DETAIL.repo, tags }, availableTags: tags });

    fireEvent.click(screen.getByRole("button", { name: "Add Tag" }));
    fireEvent.change(screen.getByPlaceholderText("Tag name"), { target: { value: "parser" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("cli")).toBeVisible();
    expect(screen.getAllByText("parser")).toHaveLength(1);
    expect(screen.getByDisplayValue("Half a thought")).toBeVisible();
    expect(api.count("GET /api/pages/repos/r1")).toBe(2);
  });

  it("adds a new collection without reloading, and lists it in the sidebar", async () => {
    const collection = { id: "c1", name: "Parsers", color: "#00f0ff" };
    const api = fakeApi({
      "/api/pages/repos/r1": () => Response.json(DETAIL),
      "/api/repos/r1/collections": () => Response.json({}, { status: 201 }),
    });
    openShell("/repos/r1");
    await screen.findByRole("heading", { name: "busy" });
    api.answers["/api/collections"] = (init) =>
      init?.method === "POST"
        ? Response.json(collection, { status: 201 })
        : Response.json([{ ...collection, repoCount: 1 }]);
    api.answers["/api/pages/repos/r1"] = () =>
      Response.json({
        ...DETAIL,
        repo: { ...DETAIL.repo, collections: [collection] },
        availableCollections: [collection],
      });

    fireEvent.click(screen.getByRole("button", { name: /add to collection/i }));
    fireEvent.change(screen.getByPlaceholderText(/collection name/i), { target: { value: "Parsers" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByRole("link", { name: /Collections \(1\)/ })).toBeVisible();
    await waitFor(() => expect(api.count("GET /api/pages/repos/r1")).toBe(2));
    expect(screen.getAllByText("Parsers")).toHaveLength(1);
  });

  it("shows what changed elsewhere when the user comes back to it", async () => {
    const api = fakeApi({ "/api/pages/repos/r1": () => Response.json(DETAIL) });
    const { router } = openShell("/repos/r1");
    await screen.findByDisplayValue("Read the docs first");

    await act(() => router.navigate({ href: "/settings" }));
    api.answers["/api/pages/repos/r1"] = () =>
      Response.json({ ...DETAIL, repo: { ...DETAIL.repo, notes: "Read them" } });
    await act(() => router.navigate({ href: "/repos/r1" }));

    expect(await screen.findByDisplayValue("Read them")).toBeVisible();
  });
});
