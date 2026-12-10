import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell, signedOut } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

describe("session guard", () => {
  it("sends a signed-out user to the login page, with the address they asked for", async () => {
    const api = fakeApi(signedOut);
    openShell("/?owned=1&q=1e3");

    expect(await screen.findByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
    expect(address()).toBe("/login?callbackUrl=%2F%3Fowned%3D1%26q%3D1e3");
    expect(api.count("GET /api/pages/dashboard")).toBe(0);
  });

  it.each([
    ["/?owned=1&q=1e3", "/?owned=1&q=1e3"],
    // A file name with a dollar, which the router must not read as a parameter.
    ["/octo/busy/blob/main/$id.tsx?plain=1#L3", "/octo/busy/blob/main/%24id.tsx?plain=1#L3"],
  ])("returns a user who has just signed in to %s", async (page, shown) => {
    fakeApi();
    openShell(`/login?callbackUrl=${encodeURIComponent(page)}`);

    await waitFor(() => expect(address()).toBe(shown));
  });

  it.each([
    "https://evil.example/",
    "//evil.example/",
    "/\\evil.example/",
    "/\t/evil.example/",
    "/.//evil.example/",
    "javascript:alert(1)",
    "/login?callbackUrl=/login",
    "",
  ])("opens the dashboard instead when asked to return to %j", async (page) => {
    fakeApi();
    openShell(`/login?callbackUrl=${encodeURIComponent(page)}`);

    await waitFor(() => expect(address()).toBe("/"));
    expect(window.location.host).toBe("localhost:3000");
  });

  it("opens the dashboard when a signed-in user visits the login page", async () => {
    fakeApi();
    openShell("/login");

    await waitFor(() => expect(address()).toBe("/"));
  });
});
