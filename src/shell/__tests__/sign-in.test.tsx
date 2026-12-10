import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell, signedOut } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const GITHUB = "https://github.com/login/oauth/authorize?client_id=x";

/** Records the page's attempt to leave, which jsdom cannot do. */
function watchDocumentNavigation() {
  const { href, origin, host, pathname, search, hash } = window.location;
  const assign = vi.fn();
  const reload = vi.fn();
  vi.stubGlobal("location", { href, origin, host, pathname, search, hash, assign, reload });
  return { assign, reload };
}

/** An Auth.js form endpoint, which answers with the address to go to next. */
function authForm(url: string) {
  return vi.fn((init?: RequestInit) => {
    void init;
    return Response.json({ url });
  });
}

describe("signing in and out", () => {
  it("starts GitHub sign-in and asks to come back to the same login address", async () => {
    const signIn = authForm(GITHUB);
    fakeApi({
      ...signedOut,
      "/api/auth/csrf": () => Response.json({ csrfToken: "csrf-1" }),
      "/api/auth/signin/github": signIn,
    });
    openShell("/login?callbackUrl=%2F%3Fowned%3D1");
    const button = await screen.findByRole("button", { name: "Sign in with GitHub" });
    const page = watchDocumentNavigation();

    fireEvent.click(button);

    await waitFor(() => expect(page.assign).toHaveBeenCalledWith(GITHUB));
    const request = signIn.mock.calls[0][0]!;
    expect(request.method).toBe("POST");
    expect(new Headers(request.headers).get("x-auth-return-redirect")).toBe("1");
    expect(Object.fromEntries(request.body as URLSearchParams)).toEqual({
      csrfToken: "csrf-1",
      callbackUrl: "http://localhost:3000/login?callbackUrl=%2F%3Fowned%3D1",
    });
  });

  it("signs out and loads the same address again", async () => {
    const signOut = authForm("http://localhost:3000/?owned=1");
    fakeApi({
      "/api/auth/csrf": () => Response.json({ csrfToken: "csrf-2" }),
      "/api/auth/signout": signOut,
    });
    openShell("/?owned=1");
    fireEvent.click(await screen.findByRole("button", { name: /Octo Owner/ }));
    const item = await screen.findByText("Sign out");
    const page = watchDocumentNavigation();

    fireEvent.click(item);

    await waitFor(() =>
      expect(page.assign).toHaveBeenCalledWith("http://localhost:3000/?owned=1"),
    );
    expect(Object.fromEntries(signOut.mock.calls[0][0]!.body as URLSearchParams)).toEqual({
      csrfToken: "csrf-2",
      callbackUrl: "http://localhost:3000/?owned=1",
    });
  });
});
