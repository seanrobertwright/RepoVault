// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NotificationsCard } from "./notifications-card";

/** The server, holding the user's setting, and the requests it was sent. */
function server(enabled: boolean, { refuseChanges = false } = {}) {
  const sent: { method: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    expect(String(url)).toBe("/api/settings/notifications");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    sent.push({ method, body });
    if (method === "PUT") {
      if (refuseChanges) return { ok: false, status: 500, json: async () => ({}) } as Response;
      enabled = (body as { enabled: boolean }).enabled;
    }
    return { ok: true, status: 200, json: async () => ({ enabled }) } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return { sent };
}

function onDesktop() {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke: vi.fn() });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("NotificationsCard", () => {
  it("isn't shown on the web, and asks nothing", () => {
    const { sent } = server(true);

    const { container } = render(<NotificationsCard />);

    expect(container).toBeEmptyDOMElement();
    expect(sent).toEqual([]);
  });

  it("shows the user's setting on desktop", async () => {
    onDesktop();
    server(false);

    render(<NotificationsCard />);

    const box = await screen.findByRole("checkbox", { name: /windows notifications/i });
    await waitFor(() => expect(box).toBeEnabled());
    expect(box).not.toBeChecked();
  });

  it("saves the setting when it is turned off", async () => {
    onDesktop();
    const { sent } = server(true);
    render(<NotificationsCard />);
    const box = await screen.findByRole("checkbox", { name: /windows notifications/i });
    await waitFor(() => expect(box).toBeChecked());

    fireEvent.click(box);

    await waitFor(() =>
      expect(sent).toContainEqual({ method: "PUT", body: { enabled: false } }),
    );
    expect(box).not.toBeChecked();
  });

  it("says so, and shows the setting as it was, when saving fails", async () => {
    onDesktop();
    server(true, { refuseChanges: true });
    render(<NotificationsCard />);
    const box = await screen.findByRole("checkbox", { name: /windows notifications/i });
    await waitFor(() => expect(box).toBeChecked());

    fireEvent.click(box);

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't be saved/i);
    expect(box).toBeChecked();
  });
});
