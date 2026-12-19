import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell, SESSION } from "./open-shell";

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

  it("tells a user who can't change the instance settings why", async () => {
    const message = "Only the one person on the allowlist can change these.";
    fakeApi({
      ...firstRun,
      "/api/settings/instance": () =>
        Response.json({ ...NO_SEARCH, editable: false, readOnly: { reason: "several_people", message } }),
    });
    openShell("/");

    const search = within(
      await within(await checklist()).findByRole("listitem", { name: /Add a web search address/ }),
    );
    expect(await search.findByText(message)).toBeVisible();
  });

  it("shows AI features and commit classification as off until a provider is ready", async () => {
    fakeApi(firstRun);
    openShell("/");

    const list = within(await checklist());
    expect(await list.findByText("AI features are off until a provider is ready.")).toBeVisible();
    expect(
      list.getByText("Commit classification is off until claude is ready or an Anthropic API key is saved."),
    ).toBeVisible();
  });

  it("shows AI features and commit classification as on once an Anthropic key is saved", async () => {
    fakeApi({
      ...firstRun,
      "/api/settings/ai": () =>
        Response.json({ ...NOTHING_CHOSEN, provider: "anthropic", isConfigured: true, hasApiKey: true }),
    });
    openShell("/");

    const list = within(await checklist());
    expect(await list.findByText("AI features are on.")).toBeVisible();
    expect(list.getByText("Commit classification is on.")).toBeVisible();
    const key = within(list.getByRole("listitem", { name: /Add an API key/ }));
    expect(key.getByText("Done")).toBeVisible();
  });

  it("keeps AI features off while the chosen command-line tool isn't ready", async () => {
    fakeApi({
      ...firstRun,
      "/api/settings/ai": () =>
        Response.json({ ...NOTHING_CHOSEN, provider: "codex-cli", isConfigured: true }),
      "/api/ai/cli-status": () =>
        Response.json({
          providers: [
            NOT_READY.providers[0],
            { id: "claude-cli", state: "ready", message: "claude 2.1.0 is ready.", version: "2.1.0" },
          ],
        }),
    });
    openShell("/");

    const list = within(await checklist());
    expect(await list.findByText("AI features are off until a provider is ready.")).toBeVisible();
    expect(list.getByText("Commit classification is on.")).toBeVisible();
  });

  it("stays dismissed once dismissed, after the app opens again", async () => {
    fakeApi(firstRun);
    openShell("/");
    fireEvent.click(
      within(await checklist()).getByRole("button", { name: "Dismiss the Get set up checklist" }),
    );
    await waitFor(() => expect(screen.queryByRole("region", { name: "Get set up" })).toBeNull());

    cleanup();
    const api = fakeApi(firstRun);
    openShell("/");

    expect(await screen.findByText("A busy repo")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Get set up" })).toBeNull();
    expect(api.count("GET /api/ai/cli-status?refresh=true")).toBe(0);
  });

  it("never holds up the dashboard while the settings it reads don't answer", async () => {
    const never = () => new Promise<Response>(() => {});
    fakeApi({ "/api/settings/ai": never, "/api/ai/cli-status": never, "/api/settings/instance": never });
    openShell("/");

    expect(await screen.findByText("A busy repo")).toBeVisible();
    expect(await checklist()).toBeVisible();
  });

  it("still shows its steps when the settings it reads fail", async () => {
    const broken = () => Response.json({ error: "Internal" }, { status: 500 });
    fakeApi({ "/api/settings/ai": broken, "/api/ai/cli-status": broken, "/api/settings/instance": broken });
    openShell("/");

    const list = within(await checklist());
    expect(list.getByRole("link", { name: "Open AI settings" })).toBeVisible();
    expect(screen.getByText("A busy repo")).toBeVisible();
    // After the query's own retries give up.
    expect(
      await list.findByText("The AI command-line tools can't be checked.", {}, { timeout: 12_000 }),
    ).toBeVisible();
  }, 20_000);

  it("puts keyboard focus on the dashboard after it is dismissed", async () => {
    fakeApi(firstRun);
    openShell("/");
    const dismiss = within(await checklist()).getByRole("button", {
      name: "Dismiss the Get set up checklist",
    });
    dismiss.focus();
    fireEvent.click(dismiss);

    await waitFor(() => expect(screen.queryByRole("region", { name: "Get set up" })).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toContainElement(screen.getByText("A busy repo"));
    expect(document.activeElement).not.toContainElement(screen.getByRole("link", { name: "AI Scout" }));
  });

  it("tells a screen reader when AI turns on, and lists only the steps", async () => {
    const api = fakeApi(firstRun);
    openShell("/");
    const list = within(await checklist());
    const status = await list.findByRole("status");
    expect(status).toHaveTextContent("AI features are off until a provider is ready.");
    expect(list.getAllByRole("listitem").map((item) => item.getAttribute("aria-labelledby"))).not.toContain(
      null,
    );
    api.answers["/api/ai/cli-status"] = () =>
      Response.json({
        providers: [
          NOT_READY.providers[0],
          { id: "claude-cli", state: "ready", message: "claude 2.1.0 is ready.", version: "2.1.0" },
        ],
      });

    fireEvent.click(list.getByRole("button", { name: "Check the command-line tools again" }));

    await waitFor(() => expect(status).toHaveTextContent("Commit classification is on."));
  });

  it("is still there for another person who signs in on the same computer", async () => {
    fakeApi(firstRun);
    openShell("/");
    fireEvent.click(
      within(await checklist()).getByRole("button", { name: "Dismiss the Get set up checklist" }),
    );
    await waitFor(() => expect(screen.queryByRole("region", { name: "Get set up" })).toBeNull());

    cleanup();
    fakeApi({
      ...firstRun,
      "/api/auth/session": () => Response.json({ ...SESSION, user: { ...SESSION.user, id: "u2" } }),
    });
    openShell("/");

    expect(await checklist()).toBeVisible();
  });

  it("marks a command-line tool done when its status is checked again after the fix", async () => {
    const api = fakeApi(firstRun);
    openShell("/");
    const list = within(await checklist());
    const claude = within(await list.findByRole("listitem", { name: /Claude Code CLI/ }));
    expect(claude.getByText("To do")).toBeVisible();
    api.answers["/api/ai/cli-status"] = (_, query) =>
      Response.json({
        providers: [
          NOT_READY.providers[0],
          query.get("refresh") === "true"
            ? { id: "claude-cli", state: "ready", message: "claude 2.1.0 is ready.", version: "2.1.0" }
            : NOT_READY.providers[1],
        ],
      });

    fireEvent.click(list.getByRole("button", { name: "Check the command-line tools again" }));

    expect(await claude.findByText("Done")).toBeVisible();
    expect(claude.getByText("claude 2.1.0 is ready.")).toBeVisible();
    expect(claude.queryByText("claude auth login")).toBeNull();
  });

  it("marks the web search step done once the address is saved in the instance settings", async () => {
    const api = fakeApi(firstRun);
    const { router } = openShell("/");
    const list = within(await checklist());
    fireEvent.click(await list.findByRole("link", { name: "Open instance settings" }));
    await waitFor(() => expect(address()).toBe("/settings/instance"));
    // The saved settings, which both the change and every later read answer.
    api.answers["/api/settings/instance"] = () =>
      Response.json({ ...NO_SEARCH, searxngUrl: setting("http://localhost:8888") });
    fireEvent.change(await screen.findByLabelText("SearXNG address"), {
      target: { value: "http://localhost:8888" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved.");

    await act(() => router.navigate({ href: "/" }));

    const search = within(
      await within(await checklist()).findByRole("listitem", { name: /Add a web search address/ }),
    );
    expect(await search.findByText("Done")).toBeVisible();
  });
});

/** The AI status in the top bar, which every page shows. */
const aiStatus = () =>
  waitFor(() => {
    const link = screen
      .getAllByRole("link")
      .find((l) => l.getAttribute("href") === "/settings/ai" && l.textContent !== "Open AI settings");
    if (!link) throw new Error("No AI status in the top bar");
    return link;
  });

describe("the AI status in the top bar", () => {
  it("still shows AI features and commit classification as off once the checklist is dismissed", async () => {
    fakeApi(firstRun);
    openShell("/");
    fireEvent.click(
      within(await checklist()).getByRole("button", { name: "Dismiss the Get set up checklist" }),
    );
    await waitFor(() => expect(screen.queryByRole("region", { name: "Get set up" })).toBeNull());

    const status = await aiStatus();
    expect(status).toHaveTextContent("AI Off");
    expect(status).toHaveTextContent("Classification off");
    expect(status).toHaveAttribute("href", "/settings/ai");
  });

  it("shows AI as off while the chosen command-line tool isn't ready", async () => {
    fakeApi({
      ...firstRun,
      "/api/settings/ai": () => Response.json({ ...NOTHING_CHOSEN, provider: "codex-cli", isConfigured: true }),
    });
    openShell("/");

    await waitFor(async () => expect(await aiStatus()).toHaveTextContent("AI Off"));
    expect(await aiStatus()).toHaveTextContent("Classification off");
  });

  it("shows AI and classification as on once an Anthropic key is saved", async () => {
    fakeApi({
      ...firstRun,
      "/api/settings/ai": () =>
        Response.json({ ...NOTHING_CHOSEN, provider: "anthropic", isConfigured: true, hasApiKey: true }),
    });
    openShell("/");

    await waitFor(async () => expect(await aiStatus()).not.toHaveTextContent("AI Off"));
    expect(await aiStatus()).not.toHaveTextContent("Classification off");
  });

  it("shows AI as off when the AI settings can't be read", async () => {
    const broken = () => Response.json({ error: "Internal" }, { status: 500 });
    fakeApi({ ...firstRun, "/api/settings/ai": broken });
    openShell("/");

    // After the query's own retries give up.
    await waitFor(async () => expect(await aiStatus()).toHaveTextContent("AI Off"), { timeout: 12_000 });
    expect(await aiStatus()).toHaveTextContent("Classification off");
  }, 20_000);
});
