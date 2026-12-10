import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const PROVIDERS = [
  { id: "none", label: "None" },
  { id: "anthropic", label: "Anthropic" },
  { id: "openrouter", label: "OpenRouter" },
];
const AI = {
  provider: "anthropic",
  model: "claude-test",
  endpointUrl: "",
  features: {},
  hasApiKey: true,
  isConfigured: true,
  availableProviders: PROVIDERS,
};
const aiApi = () =>
  fakeApi({
    "/api/settings/ai": () => Response.json(AI),
    "/api/settings/sync": () => Response.json({ syncInterval: 21600000, lastSyncedAt: null }),
  });

describe("settings", () => {
  it("shows the saved settings, and saves a new sync interval", async () => {
    const api = aiApi();
    openShell("/settings");

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeVisible();
    expect(await screen.findByText(/^Claude \(API Key\) configured \(claude-test\)/)).toBeVisible();
    const interval = await screen.findByDisplayValue("6 hours");

    fireEvent.change(interval, { target: { value: "604800000" } });

    await waitFor(() => expect(api.count("PUT /api/settings/sync")).toBe(1));
    expect(api.sent("PUT /api/settings/sync")[0].body).toEqual({ syncInterval: 604800000 });
    expect(await screen.findByDisplayValue("7 days")).toBeVisible();
  });

  it("leads to the AI settings, where the model can be changed", async () => {
    const api = aiApi();
    openShell("/settings");
    fireEvent.click(await screen.findByRole("link", { name: "Change Provider" }));

    expect(await screen.findByRole("heading", { name: "AI Settings" })).toBeVisible();
    expect(address()).toBe("/settings/ai");
    expect(screen.getByLabelText("Provider")).toHaveValue("anthropic");

    fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "openrouter" } });
    fireEvent.change(screen.getByLabelText(/^Model/), { target: { value: "octo/model" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));

    await waitFor(() => expect(api.count("PUT /api/settings/ai")).toBe(1));
    expect(api.sent("PUT /api/settings/ai")[0].body).toMatchObject({
      provider: "openrouter",
      model: "octo/model",
    });
  });
});
