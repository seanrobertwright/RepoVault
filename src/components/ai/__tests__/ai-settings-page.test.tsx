import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AiSettingsView, CliStatuses, ProviderDescriptor } from "@/generated/api-types";
import { AISettingsPage } from "../ai-settings-page";

function descriptor(id: string, label: string, isCliProvider: boolean): ProviderDescriptor {
  return {
    id,
    label,
    shortLabel: label,
    defaultModel: "",
    authType: isCliProvider ? "cli" : "apiKey",
    isCliProvider,
    availableInRemote: !isCliProvider,
    requiresApiKey: !isCliProvider,
    endpointEditable: false,
  };
}

const SETTINGS: AiSettingsView = {
  provider: "claude-cli",
  model: "sonnet",
  endpointUrl: "",
  features: {},
  isConfigured: true,
  hasApiKey: false,
  hasDefaultKey: false,
  movedFromGeminiCli: false,
  encryptionConfigured: true,
  availableProviders: [
    descriptor("none", "Disabled", false),
    descriptor("anthropic", "Claude (API Key)", false),
    descriptor("codex-cli", "OpenAI Codex CLI", true),
    descriptor("claude-cli", "Claude Code CLI", true),
    descriptor("github-copilot", "GitHub Models", true),
  ],
};

const NOT_SIGNED_IN: CliStatuses = {
  providers: [
    { id: "codex-cli", state: "notInstalled", message: "`codex` isn't installed.", command: "npm install -g @openai/codex" },
    { id: "claude-cli", state: "notSignedIn", message: "`claude` isn't signed in.", command: "claude auth login" },
    { id: "github-copilot", state: "off", message: "AI command-line tools are off, because more than one person is on the allowlist." },
  ],
};

const READY: CliStatuses = {
  providers: [
    ...NOT_SIGNED_IN.providers.filter((status) => status.id !== "claude-cli"),
    { id: "claude-cli", state: "ready", message: "`claude` 2.1.340 is ready.", version: "2.1.340" },
  ],
};

/** Answers the settings page's requests, and records the addresses asked. */
function serve(statuses: CliStatuses[]) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.startsWith("/api/ai/cli-status")) {
      const refreshes = asked.filter((address) => address.includes("refresh=true")).length;
      return json(statuses[Math.min(refreshes, statuses.length - 1)]);
    }
    if (url.startsWith("/api/settings/ai/usage")) return json({ records: [], totals: { requestCount: 0, inputTokens: 0, outputTokens: 0, totalCost: 0 } });
    if (url.startsWith("/api/settings/ai")) return json(SETTINGS);
    return new Response("{}", { status: 404 });
  });
  return asked;
}

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AISettingsPage />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AI settings: providers that run programs", () => {
  it("can't choose a provider whose program isn't ready, and says why", async () => {
    serve([NOT_SIGNED_IN]);
    show();

    const provider = await screen.findByLabelText("Provider");
    await waitFor(() => {
      const codex = within(provider).getByRole("option", { name: /OpenAI Codex CLI/ });
      expect(codex).toHaveProperty("disabled", true);
    });
    expect(within(provider).getByRole("option", { name: /GitHub Models/ })).toHaveProperty("disabled", true);
    expect(within(provider).getByRole("option", { name: "Claude (API Key)" })).toHaveProperty("disabled", false);
    // Why the programs are off on this server.
    expect(screen.getByText(/more than one person is on the allowlist/)).toBeTruthy();
  });

  it("shows the exact command to run, with no sign-in button, and refreshes on request", async () => {
    const asked = serve([NOT_SIGNED_IN, READY]);
    show();

    expect(await screen.findByText("claude auth login")).toBeTruthy();
    expect(screen.getByText("`claude` isn't signed in.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /log ?in|sign in/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Refresh status" }));

    expect(await screen.findByText("`claude` 2.1.340 is ready.")).toBeTruthy();
    expect(asked).toContain("/api/ai/cli-status?refresh=true");
    expect(screen.queryByText("claude auth login")).toBeNull();
  });
});
