import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell, REPO, SESSION, signedOut } from "./open-shell";

beforeEach(() => {
  installBrowser();
  // React and the router report the failures these tests cause.
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  closeShell();
  vi.restoreAllMocks();
});

const failure = () => Response.json({ error: "Internal server error" }, { status: 500 });

describe("pending, error and not-found states", () => {
  it("shows that the app is loading until the session is known", async () => {
    let answer!: (response: Response) => void;
    const session = new Promise<Response>((resolve) => (answer = resolve));
    fakeApi({ "/api/auth/session": async () => (await session).clone() });
    openShell("/");

    expect(await screen.findByRole("status")).toHaveTextContent("Loading");

    answer(Response.json(SESSION));
    expect(await screen.findByText("A busy repo")).toBeVisible();
    expect(screen.queryByText("Loading...")).toBeNull();
  });

  it("offers to try again when the session cannot be checked", async () => {
    const api = fakeApi({ "/api/auth/session": failure });
    openShell("/");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    expect(address()).toBe("/");

    api.answers["/api/auth/session"] = () => Response.json(SESSION);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("A busy repo")).toBeVisible();
  });

  it("offers to try again when a page cannot be loaded, and keeps the navigation", async () => {
    const api = fakeApi({ "/api/pages/dashboard": failure });
    openShell("/");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeVisible();

    api.answers["/api/pages/dashboard"] = () => Response.json({ initialRepos: [REPO] });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("A busy repo")).toBeVisible();
  });

  it("shows a not-found page with a way back to the dashboard", async () => {
    fakeApi();
    openShell("/no/such/page");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Go to the dashboard" }));

    expect(await screen.findByText("A busy repo")).toBeVisible();
    expect(address()).toBe("/");
  });

  it("asks a signed-out user to sign in before it says a page does not exist", async () => {
    fakeApi(signedOut);
    openShell("/no/such/page");

    await waitFor(() => expect(address()).toBe("/login?callbackUrl=%2Fno%2Fsuch%2Fpage"));
  });
});
