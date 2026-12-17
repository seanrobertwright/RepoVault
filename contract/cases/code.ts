import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// Browsing a repo's code on GitHub, and searching GitHub. These handlers pass on what
// GitHub answers with the user's token, so "another user" is a user whom GitHub
// doesn't let see the repo. That two users never share a cached answer is shown in
// github-cache.test.ts, because it takes two requests in a row.

const base64 = (text: string) => Buffer.from(text).toString("base64");

const github = (path: string, json: Json, headers?: Record<string, string>): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { json, ...(headers && { headers }) },
});

/** What GitHub says about something that doesn't exist, or that the user may not see. */
const hidden = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { status: 404, json: { message: "Not Found" } },
});

/** GitHub refuses, without a rate limit. */
const refused = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { status: 403, json: { message: "Resource not accessible by integration" } },
});

/**
 * GitHub's primary rate limit, with a reset that has passed. A client that waits for the
 * reset asks again at once, and gets the same answer.
 */
const RESET = "1700000000";
const rateLimited = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: {
    status: 403,
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": RESET },
    json: { message: "API rate limit exceeded for user ID 101." },
  },
});

/** GitHub's secondary rate limit, which says how many seconds to wait. */
const secondaryRateLimited = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: {
    status: 403,
    headers: { "retry-after": "1" },
    json: { message: "You have exceeded a secondary rate limit. Please wait a few minutes before you try again." },
  },
});

const REPO = {
  id: 7,
  name: "gadget",
  full_name: "acme/gadget",
  owner: { login: "acme" },
  description: "A useful gadget",
  language: "Rust",
  stargazers_count: 1200,
  forks_count: 34,
  open_issues_count: 3,
  archived: false,
  fork: false,
  default_branch: "trunk",
  html_url: "https://github.com/acme/gadget",
  homepage: "https://gadget.example",
  pushed_at: "2026-01-02T09:00:00Z",
  created_at: "2025-01-01T09:00:00Z",
};

const FORK = {
  ...REPO,
  id: 8,
  full_name: "ada/gadget",
  owner: { login: "ada" },
  description: "",
  language: null,
  homepage: "",
  pushed_at: null,
  fork: true,
  default_branch: "main",
  html_url: "https://github.com/ada/gadget",
  parent: { name: "gadget", full_name: "acme/gadget", owner: { login: "acme" }, default_branch: "trunk" },
};

const TREE: { [key: string]: Json } = {
  sha: "tree-sha",
  url: "https://api.github.com/repos/acme/gadget/git/trees/tree-sha",
  truncated: false,
  tree: [
    { path: "docs", mode: "040000", type: "tree", sha: "docs-sha" },
    { path: "docs/a #1.md", mode: "100644", type: "blob", sha: "file-sha", size: 7 },
  ],
};

const FILE = {
  type: "file",
  name: "a #1.md",
  path: "docs/a #1.md",
  size: 7,
  sha: "file-sha",
  encoding: "base64",
  // GitHub breaks the text into lines.
  content: `${base64("Read me")}\n`,
  download_url: "https://raw.githubusercontent.com/acme/gadget/feature/1/docs/a%20%231.md",
  html_url: "https://github.com/acme/gadget/blob/feature/1/docs/a%20%231.md",
};

const COMMIT_ITEM = {
  sha: "c0ffee",
  html_url: "https://github.com/acme/gadget/commit/c0ffee",
  commit: { message: "Fix the parser", author: { name: "Ada", date: "2026-01-02T09:00:00Z" } },
  author: { login: "ada", avatar_url: "https://avatars.githubusercontent.com/u/101" },
};

const COMMIT: Json = {
  sha: "c0ffee",
  html_url: "https://github.com/acme/gadget/commit/c0ffee",
  commit: {
    message: "Fix the parser\n\nIt stopped at the first quote.",
    author: { name: "Ada", email: "ada@example.com", date: "2026-01-02T09:00:00Z" },
    committer: { name: "GitHub", email: "noreply@github.com", date: "2026-01-02T09:05:00Z" },
  },
  author: { login: "ada", avatar_url: "https://avatars.githubusercontent.com/u/101" },
  committer: { login: "web-flow" },
  stats: { additions: 3, deletions: 1, total: 4 },
  files: [
    { filename: "src/parse.rs", status: "modified", additions: 3, deletions: 1, patch: "@@ -1 +1 @@" },
    { filename: "logo.png", status: "added", additions: 0, deletions: 0 },
  ],
};

const GADGET = "owner=acme&repo=gadget";

/** A link to the next page, as GitHub sends it. */
const nextPage = (path: string) => ({ link: `<https://api.github.com${path}>; rel="next"` });

export const codeCases: ContractCase[] = [
  {
    handler: "GET /api/github/repo",
    kind: "success",
    name: "a repo that is not a fork",
    path: "/api/github/repo?fullName=acme%2Fgadget",
    upstream: [github("/repos/acme/gadget", REPO)],
  },
  {
    handler: "GET /api/github/repo",
    kind: "success",
    name: "a fork, with how far it is behind its parent",
    path: "/api/github/repo?fullName=ada%2Fgadget",
    upstream: [
      github("/repos/ada/gadget", FORK),
      github("/repos/acme/gadget/compare/trunk...ada%3Amain", { behind_by: 3, ahead_by: 1 }),
    ],
  },
  {
    handler: "GET /api/github/repo",
    kind: "success",
    name: "a fork whose parent can't be compared",
    path: "/api/github/repo?fullName=ada%2Fgadget",
    upstream: [github("/repos/ada/gadget", FORK), hidden("/repos/acme/gadget/compare/trunk...ada%3Amain")],
  },
  { handler: "GET /api/github/repo", kind: "signed-out", name: "signed out", path: "/api/github/repo?fullName=acme%2Fgadget" },
  {
    handler: "GET /api/github/repo",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/repo?fullName=acme%2Fgadget",
    upstream: [hidden("/repos/acme/gadget")],
  },
  {
    handler: "GET /api/github/repo",
    kind: "other-user",
    name: "a repo that GitHub refuses to show the user",
    as: "user-bob",
    path: "/api/github/repo?fullName=acme%2Fgadget",
    upstream: [refused("/repos/acme/gadget")],
  },
  { handler: "GET /api/github/repo", kind: "bad-input", name: "no fullName", path: "/api/github/repo" },
  {
    handler: "GET /api/github/repo",
    kind: "bad-input",
    name: "a fullName without a slash",
    path: "/api/github/repo?fullName=acme",
  },
  {
    handler: "GET /api/github/repo",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/repo?fullName=acme%2Frate-limited",
    upstream: [rateLimited("/repos/acme/rate-limited")],
  },

  {
    handler: "GET /api/github/tree",
    kind: "success",
    name: "a branch with a slash and a hash",
    path: `/api/github/tree?${GADGET}&sha=feature%2F%231`,
    upstream: [github("/repos/acme/gadget/git/trees/feature%2F%231?recursive=1", TREE)],
  },
  {
    handler: "GET /api/github/tree",
    kind: "success",
    name: "HEAD without a sha",
    path: `/api/github/tree?${GADGET}`,
    upstream: [github("/repos/acme/gadget/git/trees/HEAD?recursive=1", { ...TREE, truncated: true })],
  },
  { handler: "GET /api/github/tree", kind: "signed-out", name: "signed out", path: `/api/github/tree?${GADGET}` },
  {
    handler: "GET /api/github/tree",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/tree?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget/git/trees/HEAD?recursive=1")],
  },
  { handler: "GET /api/github/tree", kind: "bad-input", name: "no repo", path: "/api/github/tree?owner=acme" },

  {
    handler: "GET /api/github/blob",
    kind: "success",
    name: "a text file",
    path: `/api/github/blob?${GADGET}&path=docs%2Fa%20%231.md&ref=feature%2F1`,
    upstream: [github("/repos/acme/gadget/contents/docs%2Fa%20%231.md?ref=feature%2F1", FILE)],
  },
  {
    handler: "GET /api/github/blob",
    kind: "success",
    name: "a file of more than 1 MB, without its text",
    path: `/api/github/blob?${GADGET}&path=big.bin`,
    upstream: [
      github("/repos/acme/gadget/contents/big.bin", { ...FILE, name: "big.bin", path: "big.bin", size: 2_000_000, encoding: "none", content: "" }),
    ],
  },
  {
    handler: "GET /api/github/blob",
    kind: "success",
    name: "a folder",
    path: `/api/github/blob?${GADGET}&path=docs`,
    upstream: [github("/repos/acme/gadget/contents/docs", [FILE])],
  },
  {
    handler: "GET /api/github/blob",
    kind: "success",
    name: "a submodule",
    path: `/api/github/blob?${GADGET}&path=vendor`,
    upstream: [
      github("/repos/acme/gadget/contents/vendor", { type: "submodule", name: "vendor", path: "vendor", sha: "sub-sha", submodule_git_url: "https://github.com/acme/vendor.git" }),
    ],
  },
  { handler: "GET /api/github/blob", kind: "signed-out", name: "signed out", path: `/api/github/blob?${GADGET}&path=README.md` },
  {
    handler: "GET /api/github/blob",
    kind: "other-user",
    name: "a file that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/blob?${GADGET}&path=README.md`,
    upstream: [hidden("/repos/acme/gadget/contents/README.md")],
  },
  { handler: "GET /api/github/blob", kind: "bad-input", name: "no path", path: `/api/github/blob?${GADGET}` },

  {
    handler: "GET /api/github/content",
    kind: "success",
    name: "a file as GitHub describes it",
    path: `/api/github/content?${GADGET}&path=README.md&ref=main`,
    upstream: [github("/repos/acme/gadget/contents/README.md?ref=main", { ...FILE, name: "README.md", path: "README.md" })],
  },
  {
    handler: "GET /api/github/content",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/content?${GADGET}&path=README.md`,
  },
  {
    handler: "GET /api/github/content",
    kind: "other-user",
    name: "a file that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/content?${GADGET}&path=README.md`,
    upstream: [hidden("/repos/acme/gadget/contents/README.md")],
  },
  { handler: "GET /api/github/content", kind: "bad-input", name: "no path", path: `/api/github/content?${GADGET}` },

  // The answers of these two are cached for five minutes, for the user who asked, and
  // the server keeps them between cases. So each case asks about its own repo.
  {
    handler: "GET /api/github/branches",
    kind: "success",
    name: "the branches with the rate limit left",
    path: "/api/github/branches?owner=acme&repo=branches-listed",
    upstream: [
      github(
        "/repos/acme/branches-listed/branches?per_page=100",
        [
          { name: "main", protected: true, commit: { sha: "c0ffee" } },
          { name: "feature/1", protected: false, commit: { sha: "beef" } },
        ],
        { "x-ratelimit-remaining": "4999", "x-ratelimit-reset": "1700000000", etag: '"branches-1"' },
      ),
    ],
  },
  {
    handler: "GET /api/github/branches",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/branches?owner=acme&repo=branches-signed-out",
  },
  {
    handler: "GET /api/github/branches",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/branches?owner=acme&repo=branches-hidden",
    upstream: [hidden("/repos/acme/branches-hidden/branches?per_page=100")],
  },
  {
    handler: "GET /api/github/branches",
    kind: "other-user",
    name: "a repo that GitHub refuses to show the user",
    as: "user-bob",
    path: "/api/github/branches?owner=acme&repo=branches-refused",
    upstream: [refused("/repos/acme/branches-refused/branches?per_page=100")],
  },
  { handler: "GET /api/github/branches", kind: "bad-input", name: "no repo", path: "/api/github/branches?owner=acme" },
  {
    handler: "GET /api/github/branches",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/branches?owner=acme&repo=branches-rate-limited",
    upstream: [rateLimited("/repos/acme/branches-rate-limited/branches?per_page=100")],
  },

  {
    handler: "GET /api/github/commits",
    kind: "success",
    name: "a page with more after it",
    path: "/api/github/commits?owner=acme&repo=commits-paged&page=2&per_page=10",
    upstream: [
      github("/repos/acme/commits-paged/commits?per_page=10&page=2", [COMMIT_ITEM], nextPage("/repos/acme/commits-paged/commits?per_page=10&page=3")),
    ],
  },
  {
    handler: "GET /api/github/commits",
    kind: "success",
    name: "the first page by default",
    path: "/api/github/commits?owner=acme&repo=commits-default",
    upstream: [github("/repos/acme/commits-default/commits?per_page=25&page=1", [COMMIT_ITEM])],
  },
  {
    handler: "GET /api/github/commits",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/commits?owner=acme&repo=commits-signed-out",
  },
  {
    handler: "GET /api/github/commits",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/commits?owner=acme&repo=commits-hidden",
    upstream: [hidden("/repos/acme/commits-hidden/commits?per_page=25&page=1")],
  },
  { handler: "GET /api/github/commits", kind: "bad-input", name: "no repo", path: "/api/github/commits?owner=acme" },
  {
    handler: "GET /api/github/commits",
    kind: "bad-input",
    name: "a page that is not a number",
    path: "/api/github/commits?owner=acme&repo=commits-bad-page&page=two",
    upstream: [github("/repos/acme/commits-bad-page/commits?per_page=25&page=two", [COMMIT_ITEM])],
  },

  {
    handler: "GET /api/github/commits/[sha]",
    kind: "success",
    name: "a commit with its files",
    path: `/api/github/commits/c0ffee?${GADGET}`,
    upstream: [github("/repos/acme/gadget/commits/c0ffee", COMMIT)],
  },
  {
    handler: "GET /api/github/commits/[sha]",
    kind: "success",
    name: "a commit whose author is not on GitHub",
    path: `/api/github/commits/beef?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget/commits/beef", {
        sha: "beef",
        html_url: "https://github.com/acme/gadget/commit/beef",
        commit: { message: "Start", author: null, committer: null },
        author: null,
        committer: null,
      }),
    ],
  },
  { handler: "GET /api/github/commits/[sha]", kind: "signed-out", name: "signed out", path: `/api/github/commits/c0ffee?${GADGET}` },
  {
    handler: "GET /api/github/commits/[sha]",
    kind: "other-user",
    name: "a commit that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/commits/c0ffee?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget/commits/c0ffee")],
  },
  { handler: "GET /api/github/commits/[sha]", kind: "bad-input", name: "no owner", path: "/api/github/commits/c0ffee?repo=gadget" },

  {
    handler: "GET /api/github/checks",
    kind: "success",
    name: "the check runs and the combined status",
    path: `/api/github/checks?${GADGET}&ref=c0ffee`,
    upstream: [
      github("/repos/acme/gadget/commits/c0ffee/check-runs", {
        total_count: 1,
        check_runs: [{ id: 1, name: "build", status: "completed", conclusion: "success" }],
      }),
      github("/repos/acme/gadget/commits/c0ffee/status", {
        state: "pending",
        sha: "c0ffee",
        statuses: [{ context: "ci/deploy", state: "pending" }],
      }),
    ],
  },
  { handler: "GET /api/github/checks", kind: "signed-out", name: "signed out", path: `/api/github/checks?${GADGET}&ref=c0ffee` },
  {
    handler: "GET /api/github/checks",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/checks?${GADGET}&ref=c0ffee`,
    upstream: [hidden("/repos/acme/gadget/commits/c0ffee/check-runs"), hidden("/repos/acme/gadget/commits/c0ffee/status")],
  },
  { handler: "GET /api/github/checks", kind: "bad-input", name: "no ref", path: `/api/github/checks?${GADGET}` },

  {
    handler: "GET /api/github/stats",
    kind: "success",
    name: "ready",
    path: `/api/github/stats?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget/stats/contributors", [{ total: 4, author: { login: "ada" }, weeks: [{ w: 1700000000, a: 3, d: 1, c: 4 }] }]),
      github("/repos/acme/gadget/stats/commit_activity", [{ total: 4, week: 1700000000, days: [0, 4, 0, 0, 0, 0, 0] }]),
      github("/repos/acme/gadget/stats/code_frequency", [[1700000000, 3, -1]]),
      github("/repos/acme/gadget/languages", { Rust: 1000, TypeScript: 200 }),
    ],
  },
  {
    handler: "GET /api/github/stats",
    kind: "success",
    name: "still being computed",
    path: `/api/github/stats?${GADGET}`,
    upstream: [
      { method: "GET", url: "https://api.github.com/repos/acme/gadget/stats/contributors", reply: { status: 202, json: {} } },
      github("/repos/acme/gadget/stats/commit_activity", []),
      github("/repos/acme/gadget/stats/code_frequency", []),
      github("/repos/acme/gadget/languages", {}),
    ],
  },
  { handler: "GET /api/github/stats", kind: "signed-out", name: "signed out", path: `/api/github/stats?${GADGET}` },
  {
    handler: "GET /api/github/stats",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/stats?${GADGET}`,
    upstream: [
      hidden("/repos/acme/gadget/stats/contributors"),
      hidden("/repos/acme/gadget/stats/commit_activity"),
      hidden("/repos/acme/gadget/stats/code_frequency"),
      hidden("/repos/acme/gadget/languages"),
    ],
  },
  { handler: "GET /api/github/stats", kind: "bad-input", name: "no repo", path: "/api/github/stats?owner=acme" },

  {
    handler: "GET /api/github/wiki",
    kind: "success",
    name: "the pages of a wiki on master",
    path: `/api/github/wiki?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget.wiki/git/trees/master?recursive=true", {
        sha: "wiki-sha",
        tree: [
          { path: "Home.md", type: "blob" },
          { path: "guides", type: "tree" },
          { path: "guides/Install.md", type: "blob" },
          { path: "logo.png", type: "blob" },
        ],
      }),
    ],
  },
  {
    handler: "GET /api/github/wiki",
    kind: "success",
    name: "the pages of a wiki on main",
    path: `/api/github/wiki?${GADGET}`,
    upstream: [
      hidden("/repos/acme/gadget.wiki/git/trees/master?recursive=true"),
      github("/repos/acme/gadget.wiki/git/trees/main?recursive=true", { sha: "wiki-sha", tree: [{ path: "Home.md", type: "blob" }] }),
    ],
  },
  {
    handler: "GET /api/github/wiki",
    kind: "success",
    name: "a repo without a wiki",
    path: `/api/github/wiki?${GADGET}`,
    upstream: [
      hidden("/repos/acme/gadget.wiki/git/trees/master?recursive=true"),
      hidden("/repos/acme/gadget.wiki/git/trees/main?recursive=true"),
    ],
  },
  {
    handler: "GET /api/github/wiki",
    kind: "success",
    name: "a page",
    path: `/api/github/wiki?${GADGET}&page=Home`,
    upstream: [github("/repos/acme/gadget.wiki/contents/Home.md", { type: "file", name: "Home.md", encoding: "base64", content: base64("# Home") })],
  },
  {
    handler: "GET /api/github/wiki",
    kind: "success",
    name: "a page whose file has no .md",
    path: `/api/github/wiki?${GADGET}&page=Notes.txt`,
    upstream: [
      hidden("/repos/acme/gadget.wiki/contents/Notes.txt.md"),
      github("/repos/acme/gadget.wiki/contents/Notes.txt", { type: "file", name: "Notes.txt", encoding: "base64", content: base64("Notes") }),
    ],
  },
  { handler: "GET /api/github/wiki", kind: "signed-out", name: "signed out", path: `/api/github/wiki?${GADGET}` },
  {
    handler: "GET /api/github/wiki",
    kind: "other-user",
    name: "a page that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/wiki?${GADGET}&page=Home`,
    upstream: [hidden("/repos/acme/gadget.wiki/contents/Home.md"), hidden("/repos/acme/gadget.wiki/contents/Home")],
  },
  { handler: "GET /api/github/wiki", kind: "bad-input", name: "no owner", path: "/api/github/wiki?repo=gadget" },

  {
    handler: "GET /api/github/status",
    kind: "success",
    name: "whether the user starred or forked each repo",
    path: "/api/github/status?repos=acme%2Fgadget%2C%20acme%2Ftool",
    upstream: [
      { method: "GET", url: "https://api.github.com/user/starred/acme/gadget", reply: { status: 204 } },
      hidden("/user/starred/acme/tool"),
      github("/user/repos?type=forks&per_page=100&sort=updated", [
        { full_name: "ada/tool", source: { full_name: "acme/tool" } },
        { full_name: "ada/other" },
      ]),
    ],
  },
  {
    handler: "GET /api/github/status",
    kind: "success",
    name: "forks on a second page",
    path: "/api/github/status?repos=acme%2Ftool",
    upstream: [
      hidden("/user/starred/acme/tool"),
      github(
        "/user/repos?type=forks&per_page=100&sort=updated",
        [{ full_name: "ada/other" }],
        nextPage("/user/repos?type=forks&per_page=100&sort=updated&page=2"),
      ),
      github("/user/repos?type=forks&per_page=100&sort=updated&page=2", [
        { full_name: "ada/tool", source: { full_name: "acme/tool" } },
      ]),
    ],
  },
  {
    handler: "GET /api/github/status",
    kind: "success",
    name: "a star check that is rate limited",
    path: "/api/github/status?repos=acme%2Fgadget",
    upstream: [rateLimited("/user/starred/acme/gadget"), github("/user/repos?type=forks&per_page=100&sort=updated", [])],
  },
  { handler: "GET /api/github/status", kind: "success", name: "no repos", path: "/api/github/status?repos=" },
  { handler: "GET /api/github/status", kind: "signed-out", name: "signed out", path: "/api/github/status?repos=acme%2Fgadget" },
  {
    handler: "GET /api/github/status",
    kind: "other-user",
    name: "ignores a parameter naming another user",
    path: "/api/github/status?repos=acme%2Fgadget&userId=user-bob",
    upstream: [hidden("/user/starred/acme/gadget"), github("/user/repos?type=forks&per_page=100&sort=updated", [])],
  },
  {
    handler: "GET /api/github/status",
    kind: "bad-input",
    name: "more than 100 repos",
    path: `/api/github/status?repos=${encodeURIComponent(Array.from({ length: 101 }, (_, i) => `acme/r${i}`).join(","))}`,
  },
  {
    handler: "GET /api/github/status",
    kind: "bad-input",
    name: "an entry that is not owner/repo",
    path: "/api/github/status?repos=acme%2Fgadget%2Cnot-a-repo",
  },

  {
    handler: "GET /api/search",
    kind: "success",
    name: "repositories",
    path: "/api/search?endpoint=repositories&q=gadget%20language%3Arust&page=2&per_page=5",
    upstream: [
      github("/search/repositories?q=gadget%20language%3Arust&page=2&per_page=5", {
        total_count: 6,
        incomplete_results: false,
        items: [{ id: 7, full_name: "acme/gadget" }],
      }),
    ],
  },
  { handler: "GET /api/search", kind: "signed-out", name: "signed out", path: "/api/search?endpoint=code&q=gadget" },
  {
    handler: "GET /api/search",
    kind: "other-user",
    name: "ignores a parameter naming another user",
    path: "/api/search?endpoint=users&q=ada&userId=user-bob",
    upstream: [github("/search/users?q=ada&page=1&per_page=20", { total_count: 0, incomplete_results: false, items: [] })],
  },
  { handler: "GET /api/search", kind: "bad-input", name: "an endpoint that is not searched", path: "/api/search?endpoint=gists&q=x" },
  { handler: "GET /api/search", kind: "bad-input", name: "no query", path: "/api/search?endpoint=code" },
  {
    handler: "GET /api/search",
    kind: "bad-input",
    name: "a query that GitHub can't read",
    path: "/api/search?endpoint=code&q=%22",
    upstream: [
      {
        method: "GET",
        url: "https://api.github.com/search/code?q=%22&page=1&per_page=20",
        reply: { status: 422, json: { message: "Validation Failed" } },
      },
    ],
  },
  {
    handler: "GET /api/search",
    kind: "bad-input",
    name: "a page that is not a number",
    path: "/api/search?endpoint=issues&q=bug&page=two",
    upstream: [github("/search/issues?q=bug&page=NaN&per_page=20", { total_count: 0, incomplete_results: false, items: [] })],
  },
  {
    handler: "GET /api/search",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/search?endpoint=commits&q=fix",
    upstream: [rateLimited("/search/commits?q=fix&page=1&per_page=20")],
  },
  {
    handler: "GET /api/search",
    kind: "bad-input",
    name: "past the secondary rate limit",
    path: "/api/search?endpoint=issues&q=crash",
    upstream: [secondaryRateLimited("/search/issues?q=crash&page=1&per_page=20")],
  },
];
