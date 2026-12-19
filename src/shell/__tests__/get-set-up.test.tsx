import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const CLAUDE = { id: "claude-cli", label: "Claude Code CLI", shortLabel: "Claude", isCliProvider: true, requiresApiKey: false };
const CODEX = { id: "codex-cli", label: "OpenAI Codex CLI", shortLabel: "Codex", isCliProvider: true, requiresApiKey: false };
const ANTHROPIC = { id: "anthropic", label: "Claude (API Key)", shortLabel: "Claude", isCliProvider: false, requiresApiKey: true };
const NONE = { id: "none", label: "Disabled", shortLabel: "Disabled", isCliProvider: false, requiresApiKey: false };

/** What `GET /api/settings/ai` sends for a user who has chosen nothing yet. */
const NOTHING_CHOSEN = {
  provider: "none",
  model: "",
  endpointUrl: "",
  features: {},
  isConfigured: false,
  hasApiKey: false,
  hasDefaultKey: false,
  movedFromGeminiCli: false,
  encryptionConfigured: true,
  availableProviders: [NONE, ANTHROPIC, CODEX, CLAUDE],
};

const NOT_READY = {
  providers: [
    { id: "codex-cli", state: "notInstalled", message: "codex isn't installed.", command: "npm install -g @openai/codex" },
    { id: "claude-cli", state: "notSignedIn", message: "claude isn't signed in.", command: "claude auth login", version: "2.1.0" },
  ],
};

const setting = (value: string | null) => ({ value, setByEnvironment: false });

/** What `GET /api/settings/instance` sends to the owner, with no search address. */
const NO_SEARCH = {
  editable: true,
  searxngUrl: setting(null),
  claudePath: setting(null),
  codexPath: setting(null),
  ghPath: setting(null),
  langfuseBaseUrl: setting(null),
  langfusePublicKey: setting(null),
  langfuseSecretKey: { isSet: false, setByEnvironment: false },
  allowlist: { entries: [], setByEnvironment: false },
};

/** The API of a user who has just signed in for the first time. */
const firstRun = {
  "/api/settings/ai": () => Response.json(NOTHING_CHOSEN),
  "/api/ai/cli-status": () => Response.json(NOT_READY),
  "/api/settings/instance": () => Response.json(NO_SEARCH),
};

const checklist = () => screen.findByRole("region", { name: "Get set up" });

describe("the Get set up checklist", () => {
  it("lists each AI command-line tool with its status and the exact command that fixes it", async () => {
    fakeApi(firstRun);
    openShell("/");

    const list = within(await checklist());
    const claude = within(await list.findByRole("listitem", { name: /Claude Code CLI/ }));
    expect(claude.getByText("claude isn't signed in.")).toBeVisible();
    expect(claude.getByText("claude auth login")).toBeVisible();
    const codex = within(list.getByRole("listitem", { name: /OpenAI Codex CLI/ }));
    expect(codex.getByText("codex isn't installed.")).toBeVisible();
    expect(codex.getByText("npm install -g @openai/codex")).toBeVisible();
  });

  it("links the API key and web search steps to the settings that do them", async () => {
    fakeApi(firstRun);
    openShell("/");

    const list = within(await checklist());
    const key = within(await list.findByRole("listitem", { name: /Add an API key/ }));
    expect(key.getByText("To do")).toBeVisible();
    expect(key.getByRole("link", { name: "Open AI settings" })).toHaveAttribute("href", "/settings/ai");
    const search = within(await list.findByRole("listitem", { name: /Add a web search address/ }));
    expect(search.getByText("To do")).toBeVisible();
    expect(search.getByRole("link", { name: "Open instance settings" })).toHaveAttribute(
      "href",
      "/settings/instance",
    );
  });
});
