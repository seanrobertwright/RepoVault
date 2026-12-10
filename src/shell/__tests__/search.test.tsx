import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const vaultAnswer = (name: string) => () =>
  Response.json({ repos: [{ id: name, fullName: `octo/${name}` }], total: 1 });

const queryInput = () => screen.getByPlaceholderText(/^Search repositories, issues/);

describe("search", () => {
  it("shows the results for the query in the address, read as plain text", async () => {
    const api = fakeApi({ "/api/repos": vaultAnswer("found") });
    openShell("/search?q=1e3");

    expect(await screen.findByRole("link", { name: /octo\/found/ })).toHaveAttribute("href", "/octo/found");
    expect(queryInput()).toHaveValue("1e3");
    expect(address()).toBe("/search?q=1e3");
    expect(api.sent("GET /api/repos").at(-1)!.query.get("search")).toBe("1e3");
  });

  it("puts a new query in the address", async () => {
    const api = fakeApi({ "/api/repos": vaultAnswer("first") });
    openShell("/search?q=first");
    await screen.findByRole("link", { name: /octo\/first/ });
    api.answers["/api/repos"] = vaultAnswer("second");

    fireEvent.change(queryInput(), { target: { value: "c++ & more" } });
    fireEvent.submit(queryInput());

    expect(await screen.findByRole("link", { name: /octo\/second/ })).toBeVisible();
    expect(window.location.pathname).toBe("/search");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("c++ & more");
  });
});
