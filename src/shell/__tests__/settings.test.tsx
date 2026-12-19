import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { AiSettingsView, ProviderDescriptor } from "@/generated/api-types";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const keyProvider = (id: string, label: string, rest: Partial<ProviderDescriptor> = {}): ProviderDescriptor => ({
  id,
  label,
  shortLabel: label,
  defaultModel: "",
  authType: "apiKey",
  isCliProvider: false,
  availableInRemote: true,
  requiresApiKey: true,
  endpointEditable: false,
  experimental: false,
  chatOnly: false,
  ...rest,
});
const PROVIDERS = [
  keyProvider("none", "Disabled", { authType: "none", requiresApiKey: false }),
  keyProvider("anthropic", "Claude (API Key)", { models: ["claude-test"] }),
  keyProvider("openrouter", "OpenRouter (API Key)", { endpointEditable: true }),
  keyProvider("gemini", "Gemini (API Key)", { models: ["gemini-2.5-flash"] }),
];
const AI = {
  provider: "anthropic",
  model: "claude-test",
  endpointUrl: "",
  features: {},
  hasApiKey: true,
  hasDefaultKey: false,
  isConfigured: true,
  movedFromGeminiCli: false,
  chatProvider: "",
  encryptionConfigured: true,
  availableProviders: PROVIDERS,
} satisfies AiSettingsView;
const aiApi = (ai: AiSettingsView = AI) =>
  fakeApi({
    "/api/settings/ai": () => Response.json(ai),
    "/api/settings/ai/usage": () =>
      Response.json({ records: [], totals: { inputTokens: 0, outputTokens: 0, totalCost: 0, requestCount: 0 } }),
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

  it("asks for the user's own key when their provider has none", async () => {
    aiApi({ ...AI, hasApiKey: false, isConfigured: false });
    openShell("/settings/ai");

    expect(await screen.findByText(/^Enter your own API key for this provider\. Each person/)).toHaveAttribute(
      "role",
      "status",
    );
    expect(screen.getByLabelText(/^API Key/)).toHaveAttribute("placeholder", "Enter API key");
  });

  it("asks someone moved from the Gemini CLI for a Gemini key", async () => {
    aiApi({ ...AI, provider: "gemini", model: "gemini-2.5-flash", hasApiKey: false, isConfigured: false, movedFromGeminiCli: true });
    openShell("/settings/ai");

    expect(await screen.findByText(/^The Gemini CLI provider is no longer available/)).toHaveAttribute("role", "status");
    expect(screen.queryByText(/^Enter your own API key/)).toBeNull();
    expect(screen.getByLabelText("Provider")).toHaveValue("gemini");
  });

  it("says when the server's own key is used, and doesn't ask for one", async () => {
    aiApi({ ...AI, hasApiKey: false, hasDefaultKey: true });
    openShell("/settings/ai");

    expect(await screen.findByText("The server's own key is used until you save one of yours.")).toBeVisible();
    expect(screen.queryByText(/^Enter your own API key/)).toBeNull();
  });
});
