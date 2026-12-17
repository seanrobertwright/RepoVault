import { cleanup, configure, render } from "@testing-library/react";
import { vi } from "vitest";
import { createShell, Shell } from "../shell";

// These tests render the whole app, which takes a while on a slow machine.
configure({ asyncUtilTimeout: 5_000 });

// The login page's background draws with WebGL, which jsdom does not have.
vi.mock("@/components/ui/grid-scan", () => ({ default: () => null, GridScan: () => null }));

/** What the session endpoint sends for a signed-in user. */
export const SESSION = {
  expires: "2999-01-01T00:00:00.000Z",
  user: { id: "u1", name: "Octo Owner", email: "octo@test.local", image: null },
  githubReauthRequired: false,
};

export const REPO = {
  id: "r1",
  name: "busy",
  owner: "octo",
  fullName: "octo/busy",
  description: "A busy repo",
  language: "Rust",
  stargazersCount: 7,
  forksCount: 3,
  source: "own",
  isFork: false,
  parentFullName: null,
  behindBy: null,
  aheadBy: null,
  forkCheckedAt: null,
  lastActivityAt: "2026-12-07T09:30:00.000Z",
  latestRelease: null,
  url: "https://github.com/octo/busy",
  tags: [],
};

export const QUIET = { ...REPO, id: "r2", name: "quiet", fullName: "octo/quiet", description: "A quiet repo" };

type Answer = (init: RequestInit | undefined, query: URLSearchParams) => Response | Promise<Response>;

/**
 * The API as the shell sees it, replaced at the network edge. `answers` is keyed
 * by path and can be changed while a test runs. An answer gets the query separately.
 * Anything else the surrounding layout asks for is missing, which it tolerates.
 */
export function fakeApi(overrides: Record<string, Answer> = {}) {
  const answers: Record<string, Answer> = {
    "/api/auth/session": () => Response.json(SESSION),
    "/api/pages/dashboard": () => Response.json({ initialRepos: [REPO] }),
    "/api/projects": () => Response.json([]),
    "/api/collections": () => Response.json([]),
    ...overrides,
  };
  const requests: { request: string; query: URLSearchParams; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const [path, query] = String(input).split("?");
    requests.push({
      request: `${init?.method?.toUpperCase() ?? "GET"} ${path}`,
      query: new URLSearchParams(query),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const answer = Object.hasOwn(answers, path) ? answers[path] : undefined;
    return answer ? answer(init, new URLSearchParams(query)) : Response.json({ error: "Not found" }, { status: 404 });
  });
  /** The requests made so far, such as "GET /api/projects", oldest first. */
  const sent = (request: string) => requests.filter((r) => r.request === request);
  return { answers, sent, count: (request: string) => sent(request).length };
}

/** What a page endpoint answers when the user has no such item. */
export const missing = () => Response.json({ error: "Not found" }, { status: 404 });

export const signedOut = { "/api/auth/session": () => Response.json(null) };

/** Opens the shell at a URL, as a browser tab would. */
export function openShell(url: string) {
  window.history.replaceState(null, "", url);
  const shell = createShell();
  render(<Shell {...shell} />);
  return shell;
}

/** The address bar, without the origin. */
export const address = () =>
  window.location.pathname + window.location.search + window.location.hash;

export function installBrowser() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
}

export function closeShell() {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
}
