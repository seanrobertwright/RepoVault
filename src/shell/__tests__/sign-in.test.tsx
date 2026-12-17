import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell, SESSION, signedOut } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

/** Records the page's attempt to leave, which jsdom cannot do. */
function watchDocumentNavigation() {
  const { href, origin, host, pathname, search, hash } = window.location;
  const assign = vi.fn();
  vi.stubGlobal("location", { href, origin, host, pathname, search, hash, assign });
  return { assign };
}

describe("signing in and out", () => {
  it("starts GitHub sign-in and asks to come back to the page the login page was given", async () => {
    fakeApi(signedOut);
    openShell("/login?callbackUrl=%2F%3Fowned%3D1");
    const button = await screen.findByRole("button", { name: "Sign in with GitHub" });
    const page = watchDocumentNavigation();

    fireEvent.click(button);

    expect(page.assign).toHaveBeenCalledWith("/api/auth/signin/github?callbackUrl=%2F%3Fowned%3D1");
  });

  it("comes back to the home page when the login page was given another site", async () => {
    fakeApi(signedOut);
    openShell("/login?callbackUrl=https%3A%2F%2Fevil.example%2F");
    const button = await screen.findByRole("button", { name: "Sign in with GitHub" });
    const page = watchDocumentNavigation();

    fireEvent.click(button);

    expect(page.assign).toHaveBeenCalledWith("/api/auth/signin/github?callbackUrl=%2F");
  });

  it("ends the session on the server, then opens the login page", async () => {
    const api = fakeApi({ "/api/auth/signout": () => new Response(null, { status: 204 }) });
    openShell("/?owned=1");
    fireEvent.click(await screen.findByRole("button", { name: /Octo Owner/ }));
    const item = await screen.findByText("Sign out");
    const page = watchDocumentNavigation();

    fireEvent.click(item);

    await waitFor(() => expect(page.assign).toHaveBeenCalledWith("http://localhost:3000/login"));
    expect(api.count("POST /api/auth/signout")).toBe(1);
  });

  it.each([
    ["sign_in_expired", "Signing in took too long. Please try again."],
    ["state_mismatch", "That sign-in didn't start on this page, so it was stopped. Please try again."],
    ["github_failed", "GitHub didn't finish signing you in. Please try again."],
    ["not_allowed", "This GitHub account isn't allowed to sign in to this RepoVault."],
    ["something_new", "Signing in failed. Please try again."],
  ])("explains the error code %s on the login page", async (code, message) => {
    fakeApi(signedOut);
    openShell(`/login?error=${code}`);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("shows no error on the login page without a code", async () => {
    fakeApi(signedOut);
    openShell("/login");
    await screen.findByRole("button", { name: "Sign in with GitHub" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a GitHub token that GitHub refused", () => {
  it("shows a banner that signs in with GitHub again and comes back to the page", async () => {
    fakeApi({ "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: true }) });
    openShell("/?owned=1");

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("Your saved repos, tags and notes are still here.");
    expect(screen.getByRole("link", { name: "Sign in with GitHub again" })).toHaveAttribute(
      "href",
      "/api/auth/signin/github?callbackUrl=%2F%3Fowned%3D1",
    );
  });

  it("shows no banner while GitHub accepts the token", async () => {
    fakeApi({ "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: false }) });
    openShell("/");
    await screen.findByRole("button", { name: /Octo Owner/ });
    expect(screen.queryByText(/Sign in with GitHub again/)).toBeNull();
  });

  it("keeps the user on a page whose data needs GitHub, and asks the session again", async () => {
    let refused = false;
    const api = fakeApi({
      "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: refused }),
      "/api/pages/dashboard": () => {
        refused = true;
        return Response.json({ error: "github_reauth_required" }, { status: 401 });
      },
    });
    openShell("/");

    expect(await screen.findByText("Sign in with GitHub again")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(api.count("GET /api/auth/session")).toBeGreaterThan(1);
  });
});
