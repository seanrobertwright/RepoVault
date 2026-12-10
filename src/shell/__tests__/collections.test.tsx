import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  address,
  closeShell,
  fakeApi,
  installBrowser,
  missing,
  openShell,
  QUIET,
  REPO,
} from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const WORK = {
  id: "c1",
  name: "Work",
  description: "For the day job",
  icon: null,
  color: "#123456",
  repoCount: 1,
};

const detail = (repos: object[], name = "Work") => ({
  collectionId: "c1",
  collection: {
    name,
    description: "For the day job",
    color: "#123456",
    icon: null,
    repoCount: repos.length,
    updatedAt: "2026-12-07T09:30:00.000Z",
  },
  repos,
});

describe("collection list", () => {
  it("shows the collections from its page endpoint, and adds a new one", async () => {
    const api = fakeApi({
      "/api/pages/collections": () => Response.json({ initialCollections: [WORK] }),
    });
    openShell("/collections");

    const card = await screen.findByRole("link", { name: /Work.*1 repo/ });
    expect(card).toHaveAttribute("href", "/collections/c1");

    api.answers["/api/collections"] = (init) =>
      init?.method === "POST"
        ? Response.json({ ...WORK, id: "c2", name: "Later", description: null }, { status: 201 })
        : Response.json([]);
    fireEvent.click(screen.getByRole("button", { name: "New Collection" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Later" } });
    fireEvent.submit(dialog.querySelector("form")!);

    expect(await screen.findByRole("link", { name: /Later.*0 repos/ })).toBeVisible();
  });
});

describe("a collection", () => {
  it("shows its repos", async () => {
    fakeApi({ "/api/pages/collections/c1": () => Response.json(detail([REPO])) });
    openShell("/collections/c1");

    expect(await screen.findByRole("heading", { name: "Work" })).toBeVisible();
    expect(screen.getByText("A busy repo")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Collections" })).toHaveAttribute(
      "href",
      "/collections",
    );
  });

  it("shows the not-found page when the user has no such collection", async () => {
    fakeApi({ "/api/pages/collections/someone-elses": missing });
    openShell("/collections/someone-elses");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  it("shows a repo added from the vault, and the sidebar's new count, without reloading", async () => {
    const api = fakeApi({
      "/api/pages/collections/c1": () => Response.json(detail([REPO])),
      "/api/repos": () => Response.json({ repos: [REPO, QUIET] }),
      "/api/collections/c1/repos": () => Response.json({}, { status: 201 }),
    });
    openShell("/collections/c1");
    await screen.findByText("A busy repo");
    api.answers["/api/pages/collections/c1"] = () => Response.json(detail([REPO, QUIET]));
    api.answers["/api/collections"] = () => Response.json([WORK]);

    fireEvent.click(screen.getByRole("button", { name: "Add Repos" }));
    fireEvent.click(await screen.findByRole("button", { name: /octo\/quiet/ }));

    expect(await screen.findByText("A quiet repo")).toBeVisible();
    expect(screen.queryByPlaceholderText("Search your vault...")).toBeNull();
    expect(await screen.findByRole("link", { name: /Collections \(1\)/ })).toBeVisible();
    expect(api.count("GET /api/pages/collections/c1")).toBe(2);
  });

  it("shows a repo again when it is removed and then added back", async () => {
    const api = fakeApi({
      "/api/pages/collections/c1": () => Response.json(detail([REPO])),
      "/api/repos": () => Response.json({ repos: [REPO] }),
      "/api/collections/c1/repos": () => Response.json({}),
    });
    openShell("/collections/c1");
    await screen.findByText("A busy repo");

    fireEvent.click(screen.getByTitle("Remove from collection"));
    await waitFor(() => expect(screen.queryByText("A busy repo")).toBeNull());
    await waitFor(() => expect(api.count("DELETE /api/collections/c1/repos")).toBe(1));
    fireEvent.click(screen.getAllByRole("button", { name: "Add Repos" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: /octo\/busy/ }));

    expect(await screen.findByText("A busy repo")).toBeVisible();
  });

  it("shows the not-found page when a refresh finds it gone", async () => {
    const api = fakeApi({
      "/api/pages/collections/c1": () => Response.json(detail([REPO])),
      "/api/repos": () => Response.json({ repos: [QUIET] }),
      "/api/collections/c1/repos": () => Response.json({}, { status: 201 }),
    });
    openShell("/collections/c1");
    await screen.findByText("A busy repo");
    api.answers["/api/pages/collections/c1"] = missing;

    fireEvent.click(screen.getByRole("button", { name: "Add Repos" }));
    fireEvent.click(await screen.findByRole("button", { name: /octo\/quiet/ }));

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  it("gives way to another collection's page", async () => {
    fakeApi({
      "/api/pages/collections/c1": () => Response.json(detail([REPO])),
      "/api/pages/collections/c2": () =>
        Response.json({ ...detail([QUIET], "Later"), collectionId: "c2" }),
    });
    const { router } = openShell("/collections/c1");
    await screen.findByRole("heading", { name: "Work" });

    await act(() => router.navigate({ href: "/collections/c2" }));

    expect(await screen.findByRole("heading", { name: "Later" })).toBeVisible();
    expect(screen.getByText("A quiet repo")).toBeVisible();
    expect(screen.queryByText("A busy repo")).toBeNull();
  });

  it("returns to the list, without the collection, after deleting it", async () => {
    const api = fakeApi({
      "/api/pages/collections": () => Response.json({ initialCollections: [WORK] }),
      "/api/pages/collections/c1": () => Response.json(detail([REPO])),
      "/api/collections/c1": () => Response.json({ success: true }),
    });
    openShell("/collections");
    fireEvent.click(await screen.findByRole("link", { name: /Work.*1 repo/ }));
    const heading = await screen.findByRole("heading", { name: "Work", level: 1 });
    api.answers["/api/pages/collections"] = () => Response.json({ initialCollections: [] });

    fireEvent.click(within(heading.parentElement!).getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Delete Collection" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Collection" }));

    expect(await screen.findByText("No collections yet")).toBeVisible();
    await waitFor(() => expect(address()).toBe("/collections"));
  });
});
