import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup as cleanupShell, fireEvent, screen, waitFor } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell, SESSION, signedOut } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

/** Records the page's attempt to leave, which jsdom cannot do. */
function watchDocumentNavigation() {
  const { href, origin, host, pathname, search, hash } = window.location;
  const assign = vi.fn();
  vi.stubGlobal("location", { href, origin, host, pathname, search, hash, assign });
  return { assign };
}

describe("signing in and out", () => {
  it("starts GitHub sign-in and asks to come back to the page the login page was given", async () => {
    fakeApi(signedOut);
    openShell("/login?callbackUrl=%2F%3Fowned%3D1");
    const button = await screen.findByRole("button", { name: "Sign in with GitHub" });
    const page = watchDocumentNavigation();

    fireEvent.click(button);

    expect(page.assign).toHaveBeenCalledWith("/api/auth/signin/github?callbackUrl=%2F%3Fowned%3D1");
  });

  it("comes back to the home page when the login page was given another site", async () => {
    fakeApi(signedOut);
    openShell("/login?callbackUrl=https%3A%2F%2Fevil.example%2F");
    const button = await screen.findByRole("button", { name: "Sign in with GitHub" });
    const page = watchDocumentNavigation();

    fireEvent.click(button);

    expect(page.assign).toHaveBeenCalledWith("/api/auth/signin/github?callbackUrl=%2F");
  });

  it("ends the session on the server, then opens the login page", async () => {
    const api = fakeApi({ "/api/auth/signout": () => new Response(null, { status: 204 }) });
    openShell("/?owned=1");
    fireEvent.click(await screen.findByRole("button", { name: /Octo Owner/ }));
    const item = await screen.findByText("Sign out");
    const page = watchDocumentNavigation();

    fireEvent.click(item);

    await waitFor(() => expect(page.assign).toHaveBeenCalledWith("http://localhost:3000/login"));
    expect(api.count("POST /api/auth/signout")).toBe(1);
  });

  it.each([
    ["sign_in_expired", "Signing in took too long. Please try again."],
    ["state_mismatch", "That sign-in didn't start on this page, so it was stopped. Please try again."],
    ["github_failed", "GitHub didn't finish signing you in. Please try again."],
    ["not_allowed", "This GitHub account isn't allowed to sign in to this RepoVault."],
    ["something_new", "Signing in failed. Please try again."],
  ])("explains the error code %s on the login page", async (code, message) => {
    fakeApi(signedOut);
    openShell(`/login?error=${code}`);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("shows no error on the login page without a code", async () => {
    fakeApi(signedOut);
    openShell("/login");
    await screen.findByRole("button", { name: "Sign in with GitHub" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a GitHub token that GitHub refused", () => {
  it("shows a banner that signs in with GitHub again and comes back to the page", async () => {
    fakeApi({ "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: true }) });
    openShell("/?owned=1");

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("Your saved repos, tags and notes are still here.");
    expect(screen.getByRole("link", { name: "Sign in with GitHub again" })).toHaveAttribute(
      "href",
      "/api/auth/signin/github?callbackUrl=%2F%3Fowned%3D1",
    );
  });

  it("shows no banner while GitHub accepts the token", async () => {
    fakeApi({ "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: false }) });
    openShell("/");
    await screen.findByRole("button", { name: /Octo Owner/ });
    expect(screen.queryByText(/Sign in with GitHub again/)).toBeNull();
  });

  it("keeps the user on a page whose data needs GitHub, and asks the session again", async () => {
    let refused = false;
    const api = fakeApi({
      "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: refused }),
      "/api/pages/dashboard": () => {
        refused = true;
        return Response.json({ error: "github_reauth_required" }, { status: 401 });
      },
    });
    openShell("/");

    expect(await screen.findByText("Sign in with GitHub again")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(api.count("GET /api/auth/session")).toBeGreaterThan(1);
  });
});

describe("signing in to the desktop app", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubGlobal("__TAURI_INTERNALS__", { invoke: vi.fn() });
  });
  afterEach(() => vi.useRealTimers());

  /** The desktop API, with the answers the status endpoint gives in turn. */
  function desktopApi(statuses: unknown[], overrides: Parameters<typeof fakeApi>[0] = {}) {
    const answers = [...statuses];
    return fakeApi({
      ...signedOut,
      "/api/auth/desktop/start": () => Response.json({ loginId: "login-1" }),
      "/api/auth/desktop/status/login-1": () => Response.json(answers.length > 1 ? answers.shift() : answers[0]),
      "/api/auth/desktop/complete": () => new Response(null, { status: 204 }),
      ...overrides,
    });
  }

  async function clickSignIn() {
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with GitHub" }));
  }

  it("waits for the browser, exchanges the one-time code, then opens the page asked for", async () => {
    const api = desktopApi([{ status: "waiting" }, { status: "waiting" }, { status: "ready", code: "one-time" }]);
    openShell("/login?callbackUrl=%2F%3Fowned%3D1");
    const page = watchDocumentNavigation();

    await clickSignIn();
    expect(await screen.findByText(/Finish signing in in your browser/)).toBeInTheDocument();
    await waitFor(() => expect(page.assign).toHaveBeenCalledWith("/?owned=1"));

    expect(api.count("POST /api/auth/desktop/start")).toBe(1);
    expect(api.count("GET /api/auth/desktop/status/login-1")).toBe(3);
    expect(api.sent("POST /api/auth/desktop/complete").map((r) => r.body)).toEqual([
      { loginId: "login-1", code: "one-time" },
    ]);
  });

  it.each([
    ["sign_in_expired", "Signing in took too long. Please try again."],
    ["not_owner", "This RepoVault belongs to another GitHub account. Sign in with the account that set it up."],
    ["state_mismatch", "That sign-in didn't start on this page, so it was stopped. Please try again."],
  ])("explains a sign-in that failed with %s, and tries again", async (error, message) => {
    const api = desktopApi([{ status: "failed", error }]);
    openShell("/login");

    await clickSignIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(api.count("POST /api/auth/desktop/complete")).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.count("POST /api/auth/desktop/start")).toBe(2));
  });

  it.each([
    ["port_unavailable", "RepoVault couldn't open a port on this computer for GitHub to come back to."],
    ["browser_unavailable", "RepoVault couldn't open your browser."],
  ])("explains a sign-in that couldn't start because of %s", async (error, message) => {
    const api = desktopApi([], {
      "/api/auth/desktop/start": () => Response.json({ error }, { status: 503 }),
    });
    openShell("/login");

    await clickSignIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(api.count("GET /api/auth/desktop/status/login-1")).toBe(0);
  });

  it("explains a code that no longer works", async () => {
    desktopApi([{ status: "ready", code: "late" }], {
      "/api/auth/desktop/complete": () => Response.json({ error: "sign_in_code_invalid" }, { status: 400 }),
    });
    openShell("/login");
    const page = watchDocumentNavigation();

    await clickSignIn();
    expect(await screen.findByRole("alert")).toHaveTextContent("Signing in took too long. Please try again.");
    expect(page.assign).not.toHaveBeenCalled();
  });

  it("asks a user whose GitHub token was refused to sign in again on the login page", async () => {
    const api = desktopApi([{ status: "ready", code: "one-time" }], {
      "/api/auth/session": () => Response.json({ ...SESSION, githubReauthRequired: true }),
    });
    openShell("/?owned=1");
    const link = await screen.findByRole("link", { name: "Sign in with GitHub again" });
    expect(link).toHaveAttribute("href", "/login?callbackUrl=%2F%3Fowned%3D1");

    cleanupShell();
    openShell("/login?callbackUrl=%2F%3Fowned%3D1");
    const page = watchDocumentNavigation();
    await clickSignIn();
    await waitFor(() => expect(page.assign).toHaveBeenCalledWith("/?owned=1"));
    expect(api.count("POST /api/auth/desktop/complete")).toBe(1);
  });
});

describe("importing the web version's database into the desktop app", () => {
  let invoke: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    invoke = vi.fn();
    vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  });

  /** The desktop API, with the import's status as it is after each change. */
  function importApi(statuses: unknown[], overrides: Parameters<typeof fakeApi>[0] = {}) {
    const answers = [...statuses];
    return fakeApi({
      ...signedOut,
      "/api/auth/desktop/import": () => Response.json(answers.length > 1 ? answers.shift() : answers[0]),
      ...overrides,
    });
  }

  it("is offered while the app has no owner, and imports the chosen file with the old key", async () => {
    importApi([
      { offered: true, imported: null },
      { offered: true, imported: { name: "Ada" } },
    ]);
    invoke.mockResolvedValue({ name: "Ada" });
    openShell("/login");

    fireEvent.change(await screen.findByLabelText(/AI_ENCRYPTION_KEY/), { target: { value: "old-key" } });
    fireEvent.click(screen.getByRole("button", { name: "Import a web database" }));

    expect(await screen.findByText(/Sign in with Ada's GitHub account to finish/)).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith("import_database", { aiEncryptionKey: "old-key" });
  });

  it("imports without the old key, which leaves the AI keys unset", async () => {
    importApi([{ offered: true, imported: null }]);
    invoke.mockResolvedValue(null);
    openShell("/login");

    fireEvent.click(await screen.findByRole("button", { name: "Import a web database" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("import_database", { aiEncryptionKey: null }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("isn't offered once the app has an owner", async () => {
    importApi([{ offered: false, imported: null }]);
    openShell("/login");

    await screen.findByRole("button", { name: "Sign in with GitHub" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Import a web database" })).toBeNull());
  });

  it("explains why a file was refused", async () => {
    importApi([{ offered: true, imported: null }]);
    const reason = "The database wasn't imported, and nothing changed: it has 2 users.";
    invoke.mockRejectedValue({ error: reason });
    openShell("/login");

    fireEvent.click(await screen.findByRole("button", { name: "Import a web database" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
  });

  it("refuses another account, and lets the import be discarded to start fresh", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = importApi(
        [
          { offered: true, imported: { name: "Ada" } },
          { offered: true, imported: null },
        ],
        {
          "/api/auth/desktop/start": () => Response.json({ loginId: "login-1" }),
          "/api/auth/desktop/status/login-1": () => Response.json({ status: "failed", error: "not_imported_account" }),
          "/api/auth/desktop/import/discard": () => new Response(null, { status: 204 }),
        },
      );
      openShell("/login");
      expect(await screen.findByText(/Sign in with Ada's GitHub account to finish/)).toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", { name: "Sign in with GitHub" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "This RepoVault holds an imported vault, so only its GitHub account can sign in.",
      );
      fireEvent.click(screen.getByRole("button", { name: "Discard the import and start fresh" }));

      await waitFor(() => expect(api.count("POST /api/auth/desktop/import/discard")).toBe(1));
      await waitFor(() => expect(screen.queryByText(/Sign in with Ada's GitHub account/)).toBeNull());
      expect(screen.queryByRole("button", { name: "Discard the import and start fresh" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the web version's sign-in page", () => {
  it("doesn't offer an import", async () => {
    const api = fakeApi(signedOut);
    openShell("/login");
    await screen.findByRole("button", { name: "Sign in with GitHub" });
    expect(screen.queryByRole("button", { name: "Import a web database" })).toBeNull();
    expect(api.count("GET /api/auth/desktop/import")).toBe(0);
  });
});
