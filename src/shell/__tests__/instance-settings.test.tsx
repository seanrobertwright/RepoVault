import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { InstanceSettings } from "@/generated/api-types";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const PATH = "/api/settings/instance";
const unset = { value: null, setByEnvironment: false };

/** What the server answers for the one person on the allowlist, with SEARXNG_URL set. */
const EDITABLE: InstanceSettings = {
  editable: true,
  readOnly: null,
  searxngUrl: { value: "http://searxng:8080", setByEnvironment: true },
  claudePath: unset,
  codexPath: { value: "/usr/local/bin/codex", setByEnvironment: false },
  ghPath: unset,
  langfuseBaseUrl: unset,
  langfusePublicKey: unset,
  langfuseSecretKey: { isSet: true, setByEnvironment: false },
  allowlist: { entries: ["101"], setByEnvironment: false },
};

const LABELS = [
  "SearXNG address",
  "Path of claude",
  "Path of codex",
  "Path of gh",
  "Langfuse address",
  "Langfuse public key",
  "Langfuse secret key",
  "Allowlist",
];

const json = (body: unknown, status = 200) => () => Response.json(body, { status });

describe("Settings → Instance", () => {
  it("gives every field a label, and shows a setting an environment variable sets as read-only", async () => {
    fakeApi({ [PATH]: json(EDITABLE) });
    openShell("/settings/instance");

    expect(await screen.findByRole("heading", { name: "Instance Settings" })).toBeVisible();
    for (const label of LABELS) expect(screen.getByLabelText(label)).toBeVisible();

    const searxng = screen.getByLabelText("SearXNG address");
    expect(searxng).toHaveValue("http://searxng:8080");
    expect(searxng).toHaveAttribute("readonly");
    expect(searxng).toHaveAccessibleDescription(/set by environment/i);

    expect(screen.getByLabelText("Path of codex")).toHaveValue("/usr/local/bin/codex");
    expect(screen.getByLabelText("Path of codex")).not.toHaveAttribute("readonly");
    // The secret is never sent, only whether it is set.
    expect(screen.getByLabelText("Langfuse secret key")).toHaveValue("");
    expect(screen.getByLabelText("Langfuse secret key")).toHaveAccessibleDescription(/saved/i);
    expect(screen.getByLabelText("Allowlist")).toHaveValue("101");
  });

  it("saves only what changed, and shows what the server saved", async () => {
    const saved = { ...EDITABLE, codexPath: unset, langfusePublicKey: { value: "pk-lf-1", setByEnvironment: false } };
    const api = fakeApi({
      [PATH]: (init) => Response.json(init?.method === "PATCH" ? saved : EDITABLE),
    });
    openShell("/settings/instance");

    fireEvent.change(await screen.findByLabelText("Path of codex"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Langfuse public key"), { target: { value: "pk-lf-1" } });
    fireEvent.change(screen.getByLabelText("Langfuse secret key"), { target: { value: "sk-lf-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.count(`PATCH ${PATH}`)).toBe(1));
    expect(api.sent(`PATCH ${PATH}`)[0].body).toEqual({
      codexPath: "",
      langfusePublicKey: "pk-lf-1",
      langfuseSecretKey: "sk-lf-1",
    });
    expect(await screen.findByText("Saved.")).toHaveAttribute("role", "status");
    expect(screen.getByLabelText("Path of codex")).toHaveValue("");
    expect(screen.getByLabelText("Langfuse secret key")).toHaveValue("");
  });

  it("announces a refused value, and marks its field", async () => {
    const api = fakeApi({
      [PATH]: (init) =>
        init?.method === "PATCH"
          ? Response.json(
              { error: "The Langfuse address must be an http or https address.", code: "invalid_value", field: "langfuseBaseUrl" },
              { status: 400 },
            )
          : Response.json(EDITABLE),
    });
    openShell("/settings/instance");

    const field = await screen.findByLabelText("Langfuse address");
    fireEvent.change(field, { target: { value: "javascript:alert(1)" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.count(`PATCH ${PATH}`)).toBe(1));
    const alert = await screen.findByText("The Langfuse address must be an http or https address.");
    expect(alert).toHaveAttribute("role", "alert");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/must be an http or https address/);
    expect(field).toHaveValue("javascript:alert(1)");
  });

  it("warns before an allowlist that would sign you out, and saves it only when asked again", async () => {
    const after = { ...EDITABLE, allowlist: { entries: ["grace"], setByEnvironment: false } };
    const api = fakeApi({
      [PATH]: (init) => {
        if (init?.method !== "PATCH") return Response.json(EDITABLE);
        const body = JSON.parse(String(init.body));
        return body.confirmed
          ? Response.json(after)
          : Response.json(
              { error: "Saving it signs you out.", code: "signs_you_out", field: "allowlist" },
              { status: 409 },
            );
      },
    });
    openShell("/settings/instance");

    fireEvent.change(await screen.findByLabelText("Allowlist"), { target: { value: "grace\n" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saving it signs you out.")).toHaveAttribute("role", "alert");
    expect(api.sent(`PATCH ${PATH}`)[0].body).toEqual({ allowlist: ["grace"] });
    fireEvent.click(screen.getByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(api.count(`PATCH ${PATH}`)).toBe(2));
    expect(api.sent(`PATCH ${PATH}`)[1].body).toEqual({ allowlist: ["grace"], confirmed: true });
    // The session ended, so the shell asks who is signed in again.
    await waitFor(() => expect(api.count("GET /api/auth/session")).toBeGreaterThan(1));
  });

  it("is read-only, and says why, when the server says it may not be changed", async () => {
    const message = "More than one person may sign in.";
    fakeApi({
      [PATH]: json({
        ...EDITABLE,
        editable: false,
        readOnly: { reason: "several_people", message },
        allowlist: { entries: ["101", "102"], setByEnvironment: false },
      }),
    });
    openShell("/settings/instance");

    expect(await screen.findByText(message)).toBeVisible();
    for (const label of LABELS) expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("is reached from the settings page", async () => {
    fakeApi({ [PATH]: json(EDITABLE) });
    openShell("/settings");
    fireEvent.click(await screen.findByRole("link", { name: "Instance settings" }));

    expect(await screen.findByRole("heading", { name: "Instance Settings" })).toBeVisible();
    expect(address()).toBe("/settings/instance");
  });

  it("leaves the allowlist unsaved and quiet when the warning is cancelled", async () => {
    const api = fakeApi({
      [PATH]: (init) =>
        init?.method === "PATCH"
          ? Response.json(
              { error: "Nobody can change these settings here afterwards.", code: "makes_settings_read_only", field: "allowlist" },
              { status: 409 },
            )
          : Response.json(EDITABLE),
    });
    openShell("/settings/instance");

    fireEvent.change(await screen.findByLabelText("Allowlist"), { target: { value: "101, bob" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Nobody can change these settings here afterwards.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Nobody can change these settings here afterwards.")).toBeNull();
    expect(api.count(`PATCH ${PATH}`)).toBe(1);
    expect(api.sent(`PATCH ${PATH}`)[0].body).toEqual({ allowlist: ["101", "bob"] });
  });
});
