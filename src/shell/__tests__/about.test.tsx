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

describe("updates in the desktop app", () => {
  type Answers = Record<string, (args: Record<string, unknown>) => unknown>;

  /** The desktop app, whose commands give `answers`. */
  function desktop(answers: Answers) {
    const invoke = vi.fn(async (command: string, args: Record<string, unknown>) => {
      const answer = answers[command];
      if (!answer) throw new Error(`unexpected command ${command}`);
      return answer(args);
    });
    vi.stubGlobal("__TAURI_INTERNALS__", { invoke, transformCallback: () => 0, unregisterCallback: () => {} });
    fakeApi({ [FILE]: text("axum 0.8.9 (MIT)") });
    openShell("/about");
    return invoke;
  }

  const SETTINGS = { automatic: true, canUpdate: true };
  const updates = () => screen.findByRole("region", { name: "Updates" });

  afterEach(() => vi.unstubAllGlobals());

  it("isn't there on the web", async () => {
    fakeApi({ [FILE]: text("axum 0.8.9 (MIT)") });
    openShell("/about");

    expect(await screen.findByRole("heading", { name: "About RepoVault" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Updates" })).toBeNull();
  });

  it("turns checking by itself off and on", async () => {
    const invoke = desktop({
      update_settings: () => SETTINGS,
      set_automatic_updates: ({ automatic }) => ({ ...SETTINGS, automatic }),
    });

    const automatic = await within(await updates()).findByRole("checkbox", {
      name: "Check for updates shortly after RepoVault starts and once a day",
    });
    await waitFor(() => expect(automatic).toBeChecked());
    fireEvent.click(automatic);

    await waitFor(() => expect(automatic).not.toBeChecked());
    expect(invoke).toHaveBeenCalledWith("set_automatic_updates", { automatic: false });
  });

  it("checks now, shows the notes as plain text, and installs only on Update and restart", async () => {
    const notes = "<img src=x onerror=alert(1)> **Faster** syncs";
    const invoke = desktop({
      update_settings: () => ({ ...SETTINGS, automatic: false }),
      check_for_update: () => ({ state: "available", version: "9.9.9", notes }),
      install_update: () => ({ outcome: "keptWorking" }),
    });
    const region = await updates();

    fireEvent.click(await within(region).findByRole("button", { name: "Check now" }));

    expect(await within(region).findByText("RepoVault 9.9.9 is out.")).toBeVisible();
    expect(within(region).getByText(notes)).toBeVisible();
    expect(region.querySelector("img")).toBeNull();
    expect(invoke).not.toHaveBeenCalledWith("install_update", expect.anything());
    fireEvent.click(within(region).getByRole("button", { name: "Update and restart" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("install_update", {}));
  });

  it("says when this is the latest version", async () => {
    desktop({ update_settings: () => SETTINGS, check_for_update: () => ({ state: "upToDate" }) });
    const region = await updates();

    fireEvent.click(await within(region).findByRole("button", { name: "Check now" }));

    expect(await within(region).findByText("You have the latest version.")).toBeVisible();
    expect(within(region).queryByRole("button", { name: "Update and restart" })).toBeNull();
  });

  it("says why a check or an update failed", async () => {
    const offline = "RepoVault couldn't reach the update server. Check your connection, then try again.";
    desktop({
      update_settings: () => SETTINGS,
      check_for_update: () => Promise.reject({ error: offline }),
    });
    const region = await updates();

    fireEvent.click(await within(region).findByRole("button", { name: "Check now" }));

    expect(await within(region).findByRole("alert")).toHaveTextContent(offline);
  });

  it("explains a build that can't update itself", async () => {
    desktop({ update_settings: () => ({ automatic: true, canUpdate: false }) });
    const region = await updates();

    expect(await within(region).findByText("This build of RepoVault can't update itself.")).toBeVisible();
    expect(within(region).queryByRole("button", { name: "Check now" })).toBeNull();
  });
});
