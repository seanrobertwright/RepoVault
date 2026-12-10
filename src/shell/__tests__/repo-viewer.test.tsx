import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { installVirtualizerJsdom } from "@/__tests__/helpers/virtualizer-jsdom";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

// The real editor needs a browser. e2e/shell opens it in one.
vi.mock("@/components/editor/monaco", () => ({
  Editor: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Editor" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

let restoreLayout: () => void;
beforeEach(() => {
  installBrowser();
  // Long lists draw only the rows that fit, so they need a size.
  restoreLayout = installVirtualizerJsdom();
  // The router reports a page that is missing.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  closeShell();
  restoreLayout();
  vi.restoreAllMocks();
});

const missing = () => Response.json({ error: "Not found" }, { status: 404 });

/** The query a page must ask its endpoint with. Any other finds nothing. */
const only = (expected: Record<string, string>, page: object) => (_: unknown, query: URLSearchParams) =>
  query.toString() === new URLSearchParams(expected).toString() ? Response.json(page) : missing();

const BUSY = { owner: "octo", repo: "busy" };
const REPO_DETAILS = {
  fullName: "octo/busy",
  openIssuesCount: 4,
  stargazersCount: 1200,
  forksCount: 34,
  isFork: false,
  defaultBranch: "trunk",
};

const entry = (type: "blob" | "tree", path: string) => ({ path, type, mode: "100644", sha: path });
const TREE = {
  sha: "t1",
  truncated: false,
  tree: [
    entry("tree", "my docs"),
    entry("blob", "my docs/$100% café #?.md"),
    entry("tree", "src"),
    entry("blob", "src/app.ts"),
  ],
};

const viewerApi = (answers: Parameters<typeof fakeApi>[0]) =>
  fakeApi({
    "/api/github/repo": only({ fullName: "octo/busy" }, REPO_DETAILS),
    ...answers,
  });

const notFoundPage = () => screen.findByRole("heading", { name: "Page not found" });

describe("repo home page", () => {
  const OVERVIEW = {
    repo: {
      description: "A busy repo",
      stargazersCount: 1200,
      forksCount: 34,
      watchersCount: 5,
      license: "MIT License",
      pushedAt: "2026-12-07T09:30:00Z",
      topics: ["terminal"],
      homepage: "https://busy.example",
      url: "https://github.com/octo/busy",
    },
    readme: "# Busy\n\nHow to use it",
  };

  it("shows the README and the repo's details, under the repo's tabs", async () => {
    viewerApi({ "/api/pages/viewer/overview": only(BUSY, OVERVIEW) });
    openShell("/octo/busy");

    expect(await screen.findByRole("heading", { name: "Busy" })).toBeVisible();
    expect(screen.getByText("MIT License")).toBeVisible();
    expect(screen.getByRole("link", { name: "busy.example" })).toHaveAttribute(
      "href",
      "https://busy.example",
    );
    const tabs = within(screen.getByRole("navigation"));
    expect(tabs.getByRole("link", { current: "page" })).toHaveTextContent("Overview");
    expect(await tabs.findByRole("link", { name: /^Issues ?4$/ })).toHaveAttribute(
      "href",
      "/octo/busy/issues",
    );
  });

  it.each(["busy.example/docs", "javascript:alert(1)"])(
    "links to a web address for the homepage %s, which does not say it is one",
    async (homepage) => {
      const page = { ...OVERVIEW, repo: { ...OVERVIEW.repo, homepage } };
      viewerApi({ "/api/pages/viewer/overview": only(BUSY, page) });
      openShell("/octo/busy");

      expect(await screen.findByRole("link", { name: homepage })).toHaveAttribute(
        "href",
        `https://${homepage}`,
      );
    },
  );

  it("counts the commits a fork is behind again after a sync", async () => {
    const fork = { ...REPO_DETAILS, isFork: true, parentFullName: "up/busy", behindBy: 3 };
    const api = viewerApi({
      "/api/pages/viewer/overview": only(BUSY, OVERVIEW),
      "/api/github/repo": only({ fullName: "octo/busy" }, fork),
      "/api/github/sync-fork": () => {
        api.answers["/api/github/repo"] = only({ fullName: "octo/busy" }, { ...fork, behindBy: 0 });
        return Response.json({});
      },
    });
    const { router } = openShell("/octo/busy");

    fireEvent.click(await screen.findByRole("button", { name: "Sync Fork" }));
    expect(await screen.findByRole("button", { name: "Synced!" })).toBeVisible();

    await act(() => router.navigate({ href: "/" }));
    await waitFor(() => expect(screen.queryByText(/3 commits behind/)).toBeNull());
    await act(() => router.navigate({ href: "/octo/busy" }));

    expect(await screen.findByRole("heading", { name: "Busy" })).toBeVisible();
    await waitFor(() => expect(screen.queryByText(/3 commits behind/)).toBeNull());
  });

  it("shows the not-found page for a repo that is missing", async () => {
    viewerApi({});
    openShell("/octo/gone");

    expect(await notFoundPage()).toBeVisible();
    expect(address()).toBe("/octo/gone");
  });
});

describe("branches page", () => {
  it("lists the branches and marks the default and the protected ones", async () => {
    viewerApi({
      "/api/pages/viewer/branches": only(BUSY, {
        branches: [
          { name: "main", isDefault: true, isProtected: true },
          { name: "feature/#1", isDefault: false, isProtected: false },
        ],
      }),
    });
    openShell("/octo/busy/branches");

    expect(await screen.findByText("feature/#1")).toBeVisible();
    expect(screen.getByText("2 branches")).toBeVisible();
    expect(screen.getAllByText("default")).toHaveLength(1);
    expect(screen.getAllByText("protected")).toHaveLength(1);
  });

  it("shows the not-found page for a repo that is missing", async () => {
    viewerApi({});
    openShell("/octo/gone/branches");

    expect(await notFoundPage()).toBeVisible();
  });
});

describe("commits page", () => {
  const commit = (subject: string) => ({
    sha: "c0ffee0000000000000000000000000000000000",
    subject,
    authorName: "Octo Owner",
    authorAvatarUrl: null,
    date: "2026-12-07T09:30:00Z",
    url: "https://github.com/octo/busy/commit/c0ffee0",
  });

  it("lists the latest commits, under the active tab", async () => {
    viewerApi({ "/api/pages/viewer/commits": only(BUSY, { commits: [commit("Fix the parser")] }) });
    openShell("/octo/busy/commits");

    expect(await screen.findByText("Fix the parser")).toBeVisible();
    expect(screen.getByText("1 commit")).toBeVisible();
    expect(screen.getByRole("link", { name: "c0ffee0" })).toHaveAttribute(
      "href",
      "https://github.com/octo/busy/commit/c0ffee0",
    );
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Commits");
  });

  it("lists the commits of the file in the address", async () => {
    viewerApi({
      "/api/pages/viewer/commits": only(
        { ...BUSY, path: "docs/a & b.md" },
        { commits: [commit("Write the docs")] },
      ),
    });
    openShell("/octo/busy/commits?path=docs%2Fa%20%26%20b.md");

    expect(await screen.findByText("Write the docs")).toBeVisible();
    expect(screen.getByText("docs/a & b.md")).toBeVisible();
  });

  it("lists every commit when the address asks for more than one file", async () => {
    viewerApi({ "/api/pages/viewer/commits": only(BUSY, { commits: [commit("Fix the parser")] }) });
    openShell("/octo/busy/commits?path=a&path=b");

    expect(await screen.findByText("Fix the parser")).toBeVisible();
  });

  it("shows the not-found page for a repo that is missing", async () => {
    viewerApi({});
    openShell("/octo/gone/commits");

    expect(await notFoundPage()).toBeVisible();
  });
});

describe("file page", () => {
  const FILE = {
    type: "file",
    name: "app.ts",
    size: 15,
    sha: "f1",
    content: 'const a = "é";\n',
    downloadUrl: "https://raw.githubusercontent.com/octo/busy/main/src/app.ts",
    htmlUrl: "https://github.com/octo/busy/blob/main/src/app.ts",
  };
  const at = (branch: string, path: string) => ({ ...BUSY, branch, path });

  it("shows the file in today's colors", async () => {
    viewerApi({ "/api/pages/viewer/file": only(at("main", "src/app.ts"), FILE) });
    openShell("/octo/busy/blob/main/src/app.ts");

    // The theme, Synthwave '84, gives storage types this yellow.
    expect(await screen.findByText("const")).toHaveStyle({ color: "#fede5d" });
    expect(screen.getByText("typescript")).toBeVisible();
    expect(screen.getByRole("link", { name: "src" })).toHaveAttribute(
      "href",
      "/octo/busy/tree/main/src",
    );
    expect(screen.getByTitle("Download")).toHaveAttribute("href", FILE.downloadUrl);
  });

  it("opens a file with special characters, on a branch with a slash", async () => {
    const file = { ...FILE, name: "$100% café #?.md", content: "Read me" };
    viewerApi({
      "/api/pages/viewer/file": only(at("feature/#1", "docs/$100% café #?.md"), file),
    });
    const url = "/octo/busy/blob/feature%2F%231/docs/%24100%25%20caf%C3%A9%20%23%3F.md";
    openShell(url);

    expect(await screen.findByText("Read me")).toBeVisible();
    expect(address()).toBe(url);
    expect(screen.getByRole("link", { name: "docs" })).toHaveAttribute(
      "href",
      "/octo/busy/tree/feature%2F%231/docs",
    );
  });

  it("does not ask for the file again when a line is linked", async () => {
    const api = viewerApi({ "/api/pages/viewer/file": only(at("main", "src/app.ts"), FILE) });
    openShell("/octo/busy/blob/main/src/app.ts");

    fireEvent.click(await screen.findByText("1", { selector: "td" }));

    await waitFor(() => expect(address()).toBe("/octo/busy/blob/main/src/app.ts#L1"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(api.count("GET /api/pages/viewer/file")).toBe(1);
  });

  it("shows the next file when the address changes to it", async () => {
    viewerApi({
      "/api/pages/viewer/file": (_, query) =>
        Response.json({ ...FILE, content: `This is ${query.get("path")}`, name: "x.txt" }),
    });
    const { router } = openShell("/octo/busy/blob/main/a.txt");
    await screen.findByText("This is a.txt");

    await act(() => router.navigate({ href: "/octo/busy/blob/main/b.txt" }));

    expect(await screen.findByText("This is b.txt")).toBeVisible();
    expect(screen.queryByText("This is a.txt")).toBeNull();
  });

  it("shows the new text after a change to the file is committed", async () => {
    const url = "/octo/busy/blob/feature%2F%231/notes.txt";
    const commits: unknown[] = [];
    const api = viewerApi({
      "/api/pages/viewer/file": only(at("feature/#1", "notes.txt"), { ...FILE, name: "notes.txt", content: "Old" }),
      "/api/github/repos/contents": (init) => {
        commits.push(JSON.parse(String(init?.body)));
        api.answers["/api/pages/viewer/file"] = only(at("feature/#1", "notes.txt"), {
          ...FILE,
          name: "notes.txt",
          content: "New",
          sha: "f2",
        });
        return Response.json({});
      },
    });
    openShell(url);

    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Editor" }), { target: { value: "New" } });
    fireEvent.click(screen.getByRole("button", { name: "Commit changes..." }));
    fireEvent.click(screen.getByRole("button", { name: "Commit changes" }));

    expect(await screen.findByRole("cell", { name: "New" })).toBeVisible();
    expect(screen.queryByRole("cell", { name: "Old" })).toBeNull();
    expect(address()).toBe(url);
    expect(commits).toEqual([
      expect.objectContaining({ branch: "feature/#1", path: "notes.txt", sha: "f1", content: btoa("New") }),
    ]);
  });

  it("shows an image", async () => {
    viewerApi({
      "/api/pages/viewer/file": only(at("main", "logo.png"), {
        ...FILE,
        name: "logo.png",
        content: null,
      }),
    });
    openShell("/octo/busy/blob/main/logo.png");

    expect(await screen.findByRole("img", { name: "logo.png" })).toHaveAttribute(
      "src",
      FILE.downloadUrl,
    );
  });

  it("offers a file it cannot show as a download", async () => {
    viewerApi({
      "/api/pages/viewer/file": only(at("main", "big.bin"), {
        ...FILE,
        name: "big.bin",
        size: 2048,
        content: null,
      }),
    });
    openShell("/octo/busy/blob/main/big.bin");

    expect(await screen.findByText("Binary file (2.0 KB)")).toBeVisible();
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute("href", FILE.downloadUrl);
  });

  it("goes on to the file tree when the address is a folder", async () => {
    viewerApi({
      "/api/pages/viewer/file": only(at("feature/#1", "src"), { type: "directory" }),
      "/api/github/tree": only({ ...BUSY, sha: "feature/#1" }, TREE),
    });
    openShell("/octo/busy/blob/feature%2F%231/src");

    expect(await screen.findByRole("link", { name: "app.ts" })).toBeVisible();
    expect(address()).toBe("/octo/busy/tree/feature%2F%231/src");
  });

  it.each(["/octo/busy/blob/main/gone.ts", "/octo/busy/blob/gone/src/app.ts", "/octo/busy/blob/main/100%"])(
    "shows the not-found page for %s, which is missing",
    async (url) => {
      viewerApi({ "/api/pages/viewer/file": only(at("main", "src/app.ts"), FILE) });
      openShell(url);

      expect(await notFoundPage()).toBeVisible();
    },
  );
});

describe("file tree page", () => {
  it("leads from a folder to a file, whatever their names are", async () => {
    viewerApi({
      "/api/github/tree": only({ ...BUSY, sha: "feature/#1" }, TREE),
      "/api/pages/viewer/file": only(
        { ...BUSY, branch: "feature/#1", path: "my docs/$100% café #?.md" },
        { type: "file", name: "x.md", size: 7, sha: "f2", content: "Read me", downloadUrl: null, htmlUrl: null },
      ),
    });
    openShell("/octo/busy/tree/feature%2F%231");

    expect(await screen.findByRole("link", { name: "src" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "app.ts" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "my docs" }));
    fireEvent.click(await screen.findByRole("link", { name: "$100% café #?.md" }));

    expect(await screen.findByText("Read me")).toBeVisible();
    expect(address()).toBe(
      "/octo/busy/blob/feature%2F%231/my%20docs/%24100%25%20caf%C3%A9%20%23%3F.md",
    );
  });

  it("shows the default branch when the address names none", async () => {
    viewerApi({ "/api/github/tree": only({ ...BUSY, sha: "trunk" }, TREE) });
    openShell("/octo/busy/tree");

    expect(await screen.findByRole("link", { name: "src" })).toHaveAttribute(
      "href",
      "/octo/busy/tree/trunk/src",
    );
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Code");
  });

  it("shows the README below the files of the repo, but not below a folder's", async () => {
    viewerApi({
      "/api/github/tree": only({ ...BUSY, sha: "main" }, TREE),
      "/api/github/content": only(
        { ...BUSY, path: "README.md" },
        { encoding: "base64", content: btoa("# How to use it") },
      ),
    });
    openShell("/octo/busy/tree/main");

    expect(await screen.findByRole("heading", { name: "How to use it" })).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "src" }));

    expect(await screen.findByRole("link", { name: "app.ts" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "How to use it" })).toBeNull();
  });

  it("finds a folder that was made after the files were listed", async () => {
    const api = viewerApi({ "/api/github/tree": only({ ...BUSY, sha: "main" }, TREE) });
    const { router } = openShell("/octo/busy/tree/main");
    await screen.findByRole("link", { name: "src" });

    const tree = [...TREE.tree, entry("tree", "new"), entry("blob", "new/a.md")];
    api.answers["/api/github/tree"] = only({ ...BUSY, sha: "main" }, { ...TREE, tree });
    await act(() => router.navigate({ href: "/octo/busy/tree/main/src" }));
    expect(api.count("GET /api/github/tree")).toBe(1);
    await act(() => router.navigate({ href: "/octo/busy/tree/main/new" }));

    expect(await screen.findByRole("link", { name: "a.md" })).toBeVisible();
    expect(api.count("GET /api/github/tree")).toBe(2);
  });

  it.each(["/octo/gone/tree", "/octo/busy/tree/gone", "/octo/busy/tree/main/gone"])(
    "shows the not-found page for %s, which is missing",
    async (url) => {
      viewerApi({ "/api/github/tree": only({ ...BUSY, sha: "main" }, TREE) });
      openShell(url);

      expect(await notFoundPage()).toBeVisible();
    },
  );
});

describe("graph page", () => {
  const sha = (n: number) => String(n).padStart(40, "0");

  /** A straight line of commits, the newest first. */
  const graph = (count: number) => {
    const numbers = Array.from({ length: count }, (_, row) => count - row);
    return {
      positions: numbers.map((n, row) => ({ sha: sha(n), laneIdx: 0, row, unreachable: false })),
      edges: numbers.slice(0, -1).map((n) => ({
        childSha: sha(n),
        parentSha: sha(n - 1),
        parentIndex: 0,
        fromLane: 0,
        toLane: 0,
      })),
      laneCount: 1,
      defaultBranchHeadSha: sha(count),
      branches: [{ name: "main", headSha: sha(count), isDefault: true }],
      tags: [],
      commitMeta: numbers.map((n) => ({
        sha: sha(n),
        authorLogin: null,
        authorName: "Octo Owner",
        types: null,
        domains: null,
        explanation: null,
        subject: `Change ${n}`,
        description: "",
        committedAt: Date.UTC(2026, 11, 7) + n,
      })),
      lastSyncedAt: null,
      aiExplanationsEnabled: false,
    };
  };

  const status = (value: string) => () =>
    Response.json({ status: value, progress: 0, total: null, lastError: null });

  const graphApi = (answers: Parameters<typeof fakeApi>[0]) =>
    viewerApi({
      "/api/settings/sync": () => Response.json({ graphStalenessMs: 0 }),
      "/api/sync/repo/octo/busy/status": status("idle"),
      ...answers,
    });

  it("draws only the part of a large graph that is in view", async () => {
    graphApi({ "/api/pages/viewer/graph": only(BUSY, graph(5000)) });
    openShell("/octo/busy/graph");

    expect(await screen.findByText("Change 5000")).toBeVisible();
    expect(screen.getByText("5000 commits")).toBeVisible();
    expect(screen.getAllByText(/^Change \d+$/).length).toBeLessThan(100);
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Graph");
  });

  it("puts the selected commit in the address, without asking for the graph again", async () => {
    const api = graphApi({
      "/api/pages/viewer/graph": only(BUSY, graph(3)),
      [`/api/github/commits/${sha(2)}`]: () =>
        Response.json({
          sha: sha(2),
          message: "Change 2",
          author: { name: "Octo Owner", email: null, date: null, avatar_url: null, login: null },
          committer: { name: "Octo Owner", date: null, login: null },
          stats: null,
          files: [{ filename: "docs/a #1.md", status: "modified", additions: 1, deletions: 0, patch: null }],
          html_url: "https://github.com/octo/busy/commit/2",
        }),
    });
    openShell("/octo/busy/graph");

    fireEvent.click(await screen.findByText("Change 2"));

    expect(await screen.findByRole("link", { name: "docs/a #1.md" })).toHaveAttribute(
      "href",
      `/octo/busy/blob/${sha(2)}/docs/a%20%231.md`,
    );
    expect(address()).toBe(`/octo/busy/graph?c=${sha(2)}`);
    expect(api.count("GET /api/pages/viewer/graph")).toBe(1);
  });

  it("adds new commits when a sync ends", async () => {
    const api = graphApi({
      "/api/pages/viewer/graph": only(BUSY, graph(1)),
      "/api/sync/repo/octo/busy": () => Response.json({}),
    });
    openShell("/octo/busy/graph");
    await screen.findByText("Change 1");

    api.answers["/api/sync/repo/octo/busy/status"] = status("completed");
    api.answers["/api/pages/viewer/graph"] = only(BUSY, graph(2));
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));

    expect(await screen.findByText("Change 2")).toBeVisible();
    expect(screen.getByText("2 commits")).toBeVisible();
  });

  it("shows the not-found page for a repo that is not saved", async () => {
    graphApi({});
    openShell("/octo/gone/graph");

    expect(await notFoundPage()).toBeVisible();
  });
});
