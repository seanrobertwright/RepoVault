import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useDashboardStore } from "@/stores/dashboard-store";
import { address, closeShell, fakeApi, installBrowser, openShell, REPO } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

/** What "Re-sync now" asks for before it refreshes the page. */
const syncAnswers = {
  "/api/settings/sync": () =>
    Response.json({ syncInterval: 0, lastSyncedAt: "2026-12-07T09:30:00.000Z" }),
  ...Object.fromEntries(
    ["owned", "stars", "forks", "following", "releases"].map((kind) => [
      `/api/import/${kind}`,
      () => Response.json({ stats: { created: 1, updated: 0 } }),
    ]),
  ),
};

describe("dashboard", () => {
  it("shows the repos from its page endpoint, inside the app's layout", async () => {
    const api = fakeApi();
    openShell("/");

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeVisible();
    expect(screen.getByText("A busy repo")).toBeVisible();
    expect(screen.getByRole("link", { name: "AI Scout" })).toHaveAttribute("href", "/scout");
    expect(screen.getByText("Octo Owner")).toBeVisible();
    expect(api.count("GET /api/pages/dashboard")).toBe(1);
  });

  it("invites a user with no repos to import them", async () => {
    fakeApi({ "/api/pages/dashboard": () => Response.json({ initialRepos: [] }) });
    openShell("/");

    expect(
      await screen.findByRole("heading", { name: "No Repositories Found" }),
    ).toBeVisible();
  });

  it("sends a user whose session has ended to the login page", async () => {
    fakeApi({
      "/api/pages/dashboard": () => Response.json({ error: "Unauthorized" }, { status: 401 }),
    });
    openShell("/?starred=1");

    await waitFor(() => expect(address()).toBe("/login?callbackUrl=%2F%3Fstarred%3D1"));
    expect(await screen.findByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
  });

  it("keeps the filters in the address, without asking for the repos again", async () => {
    const api = fakeApi();
    openShell("/?starred=1");

    const starred = await screen.findByRole("button", { name: "Starred" });
    expect(starred).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(starred);
    fireEvent.click(screen.getByRole("button", { name: "Owned" }));

    await waitFor(() => expect(address()).toBe("/?owned=1"));
    expect(screen.getByText("A busy repo")).toBeVisible();
    expect(api.count("GET /api/pages/dashboard")).toBe(1);

    await act(async () => window.history.back());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Owned" })).toHaveAttribute("aria-pressed", "false"),
    );
  });

  it("leaves a filtered dashboard for another page without changing that page's address", async () => {
    fakeApi();
    openShell("/?owned=1");

    fireEvent.click(await screen.findByRole("link", { name: "All Repos" }));

    await waitFor(() => expect(screen.queryByText("A busy repo")).toBeNull());
    expect(address()).toBe("/repos");
  });

  it("shows newly imported repos after a sync, without reloading the page", async () => {
    const api = fakeApi(syncAnswers);
    useDashboardStore.setState({ lastSyncedAt: "2026-12-07T09:30:00.000Z" });
    openShell("/");
    const sync = await screen.findByRole("button", { name: "Re-sync now" });
    api.answers["/api/pages/dashboard"] = () =>
      Response.json({
        initialRepos: [
          REPO,
          { ...REPO, id: "r2", name: "fresh", fullName: "octo/fresh", description: "Just imported" },
        ],
      });

    fireEvent.click(sync);

    expect(await screen.findByText("Just imported")).toBeVisible();
    expect(api.count("GET /api/pages/dashboard")).toBe(2);
  });

  it("sends a user whose session ended while the page was open to the login page on refresh", async () => {
    const api = fakeApi(syncAnswers);
    useDashboardStore.setState({ lastSyncedAt: "2026-12-07T09:30:00.000Z" });
    openShell("/?starred=1");
    const sync = await screen.findByRole("button", { name: "Re-sync now" });
    for (const path of Object.keys(api.answers)) {
      api.answers[path] = () => Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    api.answers["/api/auth/session"] = () => Response.json(null);

    fireEvent.click(sync);

    expect(await screen.findByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
    expect(address()).toBe("/login?callbackUrl=%2F%3Fstarred%3D1");
    expect(api.count("GET /api/pages/dashboard")).toBe(2);
  });

  it("asks for the repos again on each visit", async () => {
    const api = fakeApi();
    const { router } = openShell("/");
    await screen.findByText("A busy repo");

    await act(() => router.navigate({ href: "/repos" }));
    await act(() => router.navigate({ href: "/" }));

    expect(await screen.findByText("A busy repo")).toBeVisible();
    expect(api.count("GET /api/pages/dashboard")).toBe(2);
  });

  it.each([
    ["/terminal", "/"],
    ["/terminal?owned=1", "/?owned=1"],
  ])("opens for the old address %s", async (old, shown) => {
    fakeApi();
    openShell(old);

    expect(await screen.findByText("A busy repo")).toBeVisible();
    expect(address()).toBe(shown);
  });
});
