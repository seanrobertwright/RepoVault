import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const repo = (name: string) => ({
  id: `repo-${name}`,
  name,
  owner: "octo",
  fullName: `octo/${name}`,
  description: null,
  language: "Rust",
  stargazersCount: 7,
  forksCount: 3,
  openIssuesCount: 2,
  isArchived: false,
  isFork: false,
  source: "own",
  url: `https://github.com/octo/${name}`,
  homepage: null,
  lastActivityAt: "2026-12-07T09:30:00.000Z",
  latestRelease: null,
  latestReleaseAt: null,
  createdAt: "2026-01-01T09:00:00.000Z",
});

const page = (names: string[]) => () =>
  Response.json({
    allRepos: names.map(repo),
    savedComparisons: [],
    dataAsOf: "2026-12-07T09:30:00.000Z",
  });

const NAMES = ["a", "b", "c", "d", "e", "f"];

/** The columns of the comparison table, or none while fewer than two repos are selected. */
const compared = () =>
  screen
    .queryAllByRole("columnheader")
    .map((header) => header.textContent!.match(/^(\w+)octo$/)?.[1])
    .filter(Boolean);

describe("compare page", () => {
  it("compares the repos named in the address", async () => {
    const api = fakeApi({ "/api/pages/compare": page(NAMES) });
    openShell("/compare?repos=repo-b%2Crepo-a");

    expect(await screen.findByRole("heading", { name: "Repo Comparison" })).toBeVisible();
    expect(compared()).toEqual(["b", "a"]);
    expect(address()).toBe("/compare?repos=repo-b%2Crepo-a");
    expect(api.count("GET /api/pages/compare")).toBe(1);
  });

  it.each([
    ["repeats and blanks", "repos=repo-a,,repo-a,%20,repo-b", ["a", "b"]],
    ["unknown IDs", "repos=missing,repo-a,repo-b", ["a", "b"]],
    ["more repos than fit", "repos=repo-a,repo-b,repo-c,repo-d,repo-e,repo-f", ["a", "b", "c", "d"]],
    ["the parameter twice", "repos=repo-a,repo-b&repos=repo-c", ["a", "b"]],
    ["nothing", "repos=", []],
  ])("copes with %s", async (_case, query, names) => {
    fakeApi({ "/api/pages/compare": page(NAMES) });
    openShell(`/compare?${query}`);

    expect(await screen.findByRole("heading", { name: "Repo Comparison" })).toBeVisible();
    expect(compared()).toEqual(names);
  });

  it("adds a saved repo named by its GitHub name", async () => {
    fakeApi({ "/api/pages/compare": page(NAMES) });
    openShell("/compare?repos=repo-b&add=octo%2Fa");

    await waitFor(() => expect(compared()).toEqual(["b", "a"]));
  });

  it("fetches a repo to add that is not saved", async () => {
    const api = fakeApi({
      "/api/pages/compare": page(["b"]),
      "/api/github/repo": () => Response.json({ ...repo("new"), id: "github:octo/new" }),
    });
    openShell("/compare?repos=repo-b&add=octo%2Fnew");

    await waitFor(() => expect(compared()).toEqual(["b", "new"]));
    expect(api.count("GET /api/github/repo")).toBe(1);
  });

  it.each(["add=", "add=nonsense", "add=..%2F..%2Fadmin%3Fx", "add=a%2Fb%2Fc"])(
    "ignores %s, which does not name a repo",
    async (query) => {
      const api = fakeApi({ "/api/pages/compare": page(NAMES) });
      openShell(`/compare?${query}`);

      expect(await screen.findByText("Compare repos side by side")).toBeVisible();
      expect(api.count("GET /api/github/repo")).toBe(0);
    },
  );

  it("invites a user with no repos to import some", async () => {
    fakeApi({ "/api/pages/compare": page([]) });
    openShell("/compare?add=nonsense");

    expect(await screen.findByRole("heading", { name: "No Repositories Found" })).toBeVisible();
  });

  it("starts afresh on a new visit", async () => {
    fakeApi({ "/api/pages/compare": page(NAMES) });
    const { router } = openShell("/compare?repos=repo-a,repo-b");
    await waitFor(() => expect(compared()).toEqual(["a", "b"]));

    await act(() => router.navigate({ href: "/settings" }));
    await act(() => router.navigate({ href: "/compare?repos=repo-c,repo-d" }));

    await waitFor(() => expect(compared()).toEqual(["c", "d"]));
  });
});
