import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(() => {
  installBrowser();
  // jsdom gives every element a size of 0, and then nothing is in view.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(600);
});
afterEach(() => {
  vi.restoreAllMocks();
  closeShell();
});

const FILE = "/third-party-notices.txt";
const text = (body: string) => () => new Response(body, { headers: { "content-type": "text/plain" } });
const notices = () => screen.findByRole("region", { name: "Third-party notices" });

describe("about", () => {
  it("shows the version and RepoVault's licence, from the sidebar", async () => {
    fakeApi({ [FILE]: text("axum 0.8.9 (MIT)") });
    openShell("/settings");
    fireEvent.click(await screen.findByRole("link", { name: "About" }));

    expect(await screen.findByRole("heading", { name: "About RepoVault" })).toBeVisible();
    expect(address()).toBe("/about");
    const [, version] = /\[workspace\.package\]\r?\nversion = "([^"]+)"/.exec(
      readFileSync(resolve("Cargo.toml"), "utf8"),
    )!;
    expect(screen.getByText(`Version ${version}`)).toBeVisible();
    expect(screen.getByText(/Permission is hereby granted, free of charge/)).toBeInTheDocument();
  });

  it("shows the third-party notices, and links to the whole file", async () => {
    fakeApi({ [FILE]: text("axum 0.8.9 (MIT)\n\nCopyright axum Contributors") });
    openShell("/about");

    expect(await within(await notices()).findByText("axum 0.8.9 (MIT)")).toBeVisible();
    expect(within(await notices()).getByText("Copyright axum Contributors")).toBeVisible();
    expect(screen.getByRole("link", { name: /whole file/i })).toHaveAttribute("href", FILE);
  });

  it("draws only the part of long notices that is in view", async () => {
    const lines = Array.from({ length: 20_000 }, (_, index) => `Line ${index + 1}`);
    fakeApi({ [FILE]: text(lines.join("\n")) });
    openShell("/about");

    const region = await notices();
    expect(await within(region).findByText("Line 1")).toBeVisible();
    expect(region.querySelectorAll("*").length).toBeLessThan(200);
    expect(within(region).queryByText("Line 20000")).toBeNull();
  });

  it.each([
    ["the server fails", () => new Response("Broken", { status: 500 })],
    // What a server without the file answers: the UI's own page.
    ["there is no such file", () => new Response("<html>", { headers: { "content-type": "text/html" } })],
  ])("says so when %s, and can try again", async (_case, answer) => {
    const api = fakeApi({ [FILE]: answer });
    openShell("/about");

    expect(await screen.findByRole("alert")).toHaveTextContent("The notices could not be loaded");
    api.answers[FILE] = text("axum 0.8.9 (MIT)");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await within(await notices()).findByText("axum 0.8.9 (MIT)")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("leads to the privacy note", async () => {
    fakeApi({ [FILE]: text("axum 0.8.9 (MIT)") });
    openShell("/about");
    fireEvent.click(await screen.findByRole("link", { name: "Privacy note" }));

    expect(await screen.findByRole("heading", { name: "Privacy note", level: 1 })).toBeVisible();
    expect(address()).toBe("/privacy");
    for (const topic of ["What stays with you", "What leaves, and when", "How to remove your data"]) {
      expect(screen.getByRole("heading", { name: topic })).toBeVisible();
    }
  });
});
