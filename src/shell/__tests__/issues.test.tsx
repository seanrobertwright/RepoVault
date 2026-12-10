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

const issue = (number: number, title: string, state = "open") => ({
  number,
  title,
  state,
  labels: [{ name: "bug", color: "ff0000" }],
  created_at: "2026-12-07T09:30:00Z",
  user: { login: "ada" },
  comments: 2,
});

/** The issue list, by state and page. */
const LISTS: Record<string, object> = {
  "open 1": { items: [issue(12, "Crash on start")], hasMore: true },
  "open 2": { items: [issue(3, "Typo in the docs")], hasMore: false },
  "closed 1": { items: [issue(7, "Slow search", "closed")], hasMore: false },
};

const issuesApi = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    "/api/github/repo": () =>
      Response.json({ fullName: "octo/busy", openIssuesCount: 4, stargazersCount: 1200 }),
    "/api/github/issues": (_, query) =>
      Response.json(LISTS[`${query.get("state")} ${query.get("page")}`]),
    ...overrides,
  });

describe("issue list page", () => {
  it("lists the open issues, under the repo's tabs", async () => {
    issuesApi();
    openShell("/octo/busy/issues");

    expect(await screen.findByRole("link", { name: /Crash on start/ })).toHaveAttribute(
      "href",
      "/octo/busy/issues/12",
    );
    const tabs = within(screen.getByRole("navigation"));
    expect(tabs.getByRole("link", { current: "page" })).toHaveTextContent("Issues");
    expect(tabs.getByRole("link", { name: "Actions" })).toHaveAttribute("href", "/octo/busy/actions");
  });

  it("loads further pages and starts again at the first when the state changes", async () => {
    issuesApi();
    openShell("/octo/busy/issues");

    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText("Typo in the docs")).toBeVisible();
    expect(screen.getByText("Page 2")).toBeVisible();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    expect(await screen.findByText("Slow search")).toBeVisible();
    expect(screen.getByRole("button", { pressed: true })).toHaveTextContent("Closed");
  });

  it("starts at the first page of another repo", async () => {
    issuesApi();
    const { router } = openShell("/octo/busy/issues");
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("Page 2");

    await act(() => router.navigate({ href: "/octo/other/issues" }));

    expect(await screen.findByText("Page 1")).toBeVisible();
  });
});

describe("issue page", () => {
  const detailApi = (overrides: Parameters<typeof fakeApi>[0] = {}) => {
    const comments = [
      { id: 1, body: "Same here", created_at: "2026-12-08T09:30:00Z", user: { login: "bob", avatar_url: "/bob.png" } },
    ];
    return issuesApi({
      "/api/github/issues/12": () =>
        Response.json({
          ...issue(12, "Crash on start"),
          body: "It **crashes**",
          milestone: null,
          assignees: [],
        }),
      "/api/github/issues/12/comments": (init) => {
        if (init?.method === "POST") {
          const { body } = JSON.parse(String(init.body));
          comments.push({ ...comments[0], id: 2, body });
        }
        return Response.json(comments);
      },
      "/api/github/issues/13": () =>
        Response.json({ ...issue(13, "Crash on exit"), body: "", milestone: null, assignees: [] }),
      "/api/github/issues/13/comments": () => Response.json([]),
      ...overrides,
    });
  };

  it("shows the issue and its comments, and adds one", async () => {
    detailApi();
    openShell("/octo/busy/issues/12");

    expect(await screen.findByRole("heading", { name: "Crash on start #12" })).toBeVisible();
    expect(screen.getByText("crashes").tagName).toBe("STRONG");
    expect(await screen.findByText("Same here")).toBeVisible();

    fireEvent.change(screen.getByPlaceholderText("Add a comment..."), {
      target: { value: "Fixed on trunk" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));

    expect(await screen.findByText("2 comments")).toBeVisible();
    expect(screen.getByText("Fixed on trunk")).toBeVisible();
  });

  it("keeps an unsent comment on its own issue", async () => {
    detailApi();
    const { router } = openShell("/octo/busy/issues/13");
    await screen.findByRole("heading", { name: "Crash on exit #13" });
    await act(() => router.navigate({ href: "/octo/busy/issues/12" }));
    fireEvent.change(await screen.findByPlaceholderText("Add a comment..."), {
      target: { value: "Only about the start" },
    });

    await act(() => router.navigate({ href: "/octo/busy/issues/13" }));

    expect(await screen.findByRole("heading", { name: "Crash on exit #13" })).toBeVisible();
    expect(screen.getByPlaceholderText("Add a comment...")).toHaveValue("");
  });

  it("closes the issue for the reason chosen in the menu", async () => {
    let sent: unknown;
    const api = detailApi({
      "/api/github/issues/12": (init) => {
        const state = init?.method === "PATCH" || sent ? "closed" : "open";
        if (init?.method === "PATCH") sent = JSON.parse(String(init.body));
        return Response.json({
          ...issue(12, "Crash on start", state),
          body: "",
          milestone: null,
          assignees: [],
        });
      },
    });
    openShell("/octo/busy/issues/12");

    const menuButton = await screen.findByRole("button", { name: "Choose why to close" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Close as not planned" }));

    expect(await screen.findByRole("button", { name: "Reopen issue" })).toBeVisible();
    expect(sent).toEqual({ state: "closed", state_reason: "not_planned" });
    expect(api.count("PATCH /api/github/issues/12")).toBe(1);
  });

  it.each([
    [404, "does not have"],
    [410, "has deleted"],
  ])("shows the not-found page after a %i, for an issue that GitHub %s", async (status) => {
    const api = detailApi({
      "/api/github/issues/99999": () => Response.json({ error: "Missing" }, { status }),
    });
    openShell("/octo/busy/issues/99999");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(api.count("GET /api/github/issues/99999")).toBe(1);
  });

  it("offers to try again when the issue could not be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = detailApi();
    const answer = api.answers["/api/github/issues/12"];
    api.answers["/api/github/issues/12"] = () => new Response(null, { status: 500 });
    openShell("/octo/busy/issues/12");

    const again = await screen.findByRole("button", { name: "Try again" });
    api.answers["/api/github/issues/12"] = answer;
    fireEvent.click(again);

    expect(await screen.findByRole("heading", { name: "Crash on start #12" })).toBeVisible();
  });

  // The last one is too large for JavaScript to tell from the number before it.
  it.each(["abc", "0", "12abc", "1.5", "-3", "9007199254740993"])(
    "shows the not-found page for the number %j, which no issue can have",
    async (number) => {
      const api = detailApi();
      openShell(`/octo/busy/issues/${number}`);

      expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
      expect(api.count(`GET /api/github/issues/${Number(number)}`)).toBe(0);
      expect(api.count(`GET /api/github/issues/${parseInt(number, 10)}`)).toBe(0);
    },
  );
});

describe("new issue page", () => {
  it("creates an issue with a label and opens it", async () => {
    let sent: unknown;
    issuesApi({
      "/api/github/labels": () => Response.json([{ name: "bug", color: "ff0000" }]),
      "/api/github/milestones": () => Response.json([]),
      "/api/github/issues/create": (init, query) => {
        sent = { to: query.toString(), ...JSON.parse(String(init?.body)) };
        return Response.json({ number: 40 });
      },
      "/api/github/issues/40": () =>
        Response.json({ ...issue(40, "Crash on exit"), body: "", milestone: null, assignees: [] }),
    });
    openShell("/octo/busy/issues");

    fireEvent.click(await screen.findByRole("link", { name: "New Issue" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Title" }), {
      target: { value: "Crash on exit" },
    });
    expect(screen.getByRole("textbox", { name: "Description" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Select labels" }));
    fireEvent.click(await screen.findByRole("button", { name: "bug" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit new issue" }));

    await waitFor(() => expect(address()).toBe("/octo/busy/issues/40"));
    expect(sent).toEqual({ to: "owner=octo&repo=busy", title: "Crash on exit", labels: ["bug"] });
    expect(await screen.findByRole("heading", { name: "Crash on exit #40" })).toBeVisible();
  });
});
