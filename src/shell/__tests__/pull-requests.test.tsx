import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(() => {
  installBrowser();
  // The router reports a page that is missing.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  closeShell();
  vi.restoreAllMocks();
});

const notFoundPage = () => screen.findByRole("heading", { name: "Page not found" });

const pull = (number: number, title: string, state = "open") => ({
  number,
  title,
  state,
  draft: false,
  merged_at: null,
  created_at: "2026-12-07T09:30:00Z",
  user: { login: "ada", avatar_url: "/ada.png" },
  labels: [],
});

/** The open pull requests, 25 to a page. */
const OPEN = Array.from({ length: 27 }, (_, index) => pull(index + 1, `Change ${index + 1}`));

/** What the pull request endpoint sends, which does not repeat the number. */
const DETAIL = {
  title: "Add search",
  body: "It **finds** things",
  state: "open",
  draft: false,
  merged: false,
  merged_at: null,
  mergeable: true,
  mergeable_state: "clean",
  head: { sha: "c0ffee", ref: "search" },
  base: { ref: "trunk" },
  user: { login: "ada", avatar_url: "/ada.png" },
  created_at: "2026-12-07T09:30:00Z",
};

const pullsApi = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    "/api/github/pulls": (_, query) => {
      const start = (Number(query.get("page")) - 1) * 25;
      const list = query.get("state") === "open" ? OPEN : [pull(90, "Old idea", "closed")];
      return Response.json({ items: list.slice(start, start + 25) });
    },
    "/api/github/pulls/8": () => Response.json(DETAIL),
    "/api/github/pulls/8/files": () =>
      Response.json([
        {
          filename: "src/search.ts",
          status: "modified",
          additions: 1,
          deletions: 1,
          changes: 2,
          patch: "@@ -1 +1 @@\n-const found = 0;\n+const found = 1;",
        },
      ]),
    "/api/github/pulls/8/reviews": () => Response.json([]),
    "/api/github/pulls/8/comments": () => Response.json([]),
    "/api/github/checks": () =>
      Response.json({ checkRuns: [{ name: "lint", status: "completed", conclusion: "success" }] }),
    ...overrides,
  });

describe("pull request list page", () => {
  it("lists the open pull requests, under the repo's tabs", async () => {
    pullsApi();
    openShell("/octo/busy/pulls");

    expect(await screen.findByRole("link", { name: /Change 8/ })).toHaveAttribute(
      "href",
      "/octo/busy/pulls/8",
    );
    const tabs = within(screen.getByRole("navigation"));
    expect(tabs.getByRole("link", { current: "page" })).toHaveTextContent("Pull Requests");
  });

  it("loads further pages and starts again at the first when the state changes", async () => {
    pullsApi();
    openShell("/octo/busy/pulls");

    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText("Change 27")).toBeVisible();
    expect(screen.getByText("Page 2")).toBeVisible();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    expect(await screen.findByText("Old idea")).toBeVisible();
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent("Closed");
  });

  it("starts at the first page of another repo", async () => {
    pullsApi();
    const { router } = openShell("/octo/busy/pulls");
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("Page 2");

    await act(() => router.navigate({ href: "/octo/other/pulls" }));

    expect(await screen.findByText("Page 1")).toBeVisible();
  });
});

describe("pull request page", () => {
  it("shows the pull request, its checks and its changed files", async () => {
    pullsApi();
    openShell("/octo/busy/pulls/8");

    expect(await screen.findByRole("heading", { name: "Add search #8" })).toBeVisible();
    expect(screen.getByText("finds").tagName).toBe("STRONG");
    expect(await screen.findByText("1/1 checks passed")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Files changed/ }));
    expect(await screen.findByText("1 file changed")).toBeVisible();
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent("Files changed");
    expect(screen.getByText(/found = 1/)).toBeVisible();
  });

  it("merges the pull request at the commit on screen", async () => {
    let sent: unknown;
    pullsApi({
      "/api/github/pulls/8/merge": (init) => {
        sent = { method: init?.method, ...JSON.parse(String(init?.body)) };
        return Response.json({ merged: true });
      },
    });
    openShell("/octo/busy/pulls/8");

    fireEvent.click(await screen.findByRole("button", { name: "Merge" }));

    expect(await screen.findByText("PR merged!")).toBeVisible();
    expect(sent).toEqual({ method: "PUT", merge_method: "merge", sha: "c0ffee" });
  });

  it("comments on a line of the diff at the commit on screen", async () => {
    let sent: unknown;
    pullsApi({
      "/api/github/pulls/8/reviews/comments": (init) => {
        sent = JSON.parse(String(init?.body));
        return Response.json({ id: 2200000001, body: "Why one?", path: "src/search.ts", line: 1 });
      },
    });
    openShell("/octo/busy/pulls/8");
    fireEvent.click(await screen.findByRole("button", { name: /Files changed/ }));
    await screen.findByText(/found = 1/);

    // The gutter of the added line, whose new number is 1.
    const gutters = [...document.querySelectorAll<HTMLElement>("td.diff-gutter-insert")];
    fireEvent.click(gutters[gutters.length - 1]);
    const box = await screen.findByPlaceholderText("Comment on src/search.ts:1...");
    fireEvent.change(box, { target: { value: "Why one?" } });
    fireEvent.click(within(box.closest("form")!).getByRole("button", { name: "Comment" }));

    await waitFor(() =>
      expect(sent).toEqual({
        body: "Why one?",
        path: "src/search.ts",
        line: 1,
        side: "RIGHT",
        commit_id: "c0ffee",
      }),
    );
  });

  it("says why a notification led here until the user dismisses it", async () => {
    pullsApi();
    openShell("/octo/busy/pulls/8?reason=review_requested");

    const banner = await screen.findByText("You were asked to review this PR");
    fireEvent.click(within(banner.parentElement!).getByRole("button"));

    await waitFor(() => expect(address()).toBe("/octo/busy/pulls/8"));
    expect(screen.queryByText("You were asked to review this PR")).toBeNull();
  });

  it.each([
    ["a number that no pull request can have", "8x"],
    ["a pull request that GitHub does not have", "99999"],
  ])("shows the not-found page for %s", async (_, number) => {
    pullsApi();
    openShell(`/octo/busy/pulls/${number}`);

    expect(await notFoundPage()).toBeVisible();
  });
});

describe("new pull request page", () => {
  const branch = (name: string) => ({ name, protected: false, commit: { sha: name } });
  const newApi = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
    pullsApi({
      "/api/pages/viewer/new-pull-request": (_, query) =>
        query.toString() === "owner=octo&repo=busy"
          ? Response.json({ defaultBranch: "trunk" })
          : Response.json({ error: "Not found" }, { status: 404 }),
      "/api/github/branches": () => Response.json({ items: [branch("search"), branch("trunk")] }),
      ...overrides,
    });

  it("opens a pull request into the default branch, and shows it", async () => {
    let sent: unknown;
    newApi({
      "/api/github/pulls/create": (init) => {
        sent = JSON.parse(String(init?.body));
        return Response.json({ number: 8 });
      },
    });
    openShell("/octo/busy/pulls/new");

    expect(await screen.findByRole("heading", { name: "New Pull Request" })).toBeVisible();
    expect(screen.getByRole("button", { name: "trunk" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Select branch" }));
    fireEvent.click(await screen.findByRole("button", { name: "search" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Title" }), {
      target: { value: "Add search" },
    });
    expect(screen.getByRole("textbox", { name: "Description" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Create pull request" }));

    await waitFor(() => expect(address()).toBe("/octo/busy/pulls/8"));
    expect(sent).toEqual({
      owner: "octo",
      repo: "busy",
      title: "Add search",
      body: "",
      head: "search",
      base: "trunk",
      draft: false,
    });
    expect(await screen.findByRole("heading", { name: "Add search #8" })).toBeVisible();
  });

  it("shows the not-found page for a repo that is missing", async () => {
    const api = newApi();
    openShell("/octo/gone/pulls/new");

    expect(await notFoundPage()).toBeVisible();
    expect(api.count("GET /api/pages/viewer/new-pull-request")).toBe(1);
  });

  it("sends a user whose session has ended to the login page", async () => {
    newApi({
      "/api/pages/viewer/new-pull-request": () =>
        Response.json({ error: "Unauthorized" }, { status: 401 }),
    });
    openShell("/octo/busy/pulls/new");

    await waitFor(() => expect(address()).toBe("/login?callbackUrl=%2Focto%2Fbusy%2Fpulls%2Fnew"));
  });
});
