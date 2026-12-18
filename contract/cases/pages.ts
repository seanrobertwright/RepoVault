import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

const base64 = (text: string) => Buffer.from(text).toString("base64");

const github = (path: string, json: Json): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { json },
});

/** What GitHub says about something that doesn't exist, or that the user may not see. */
const hidden = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { status: 404, json: { message: "Not Found" } },
});

const REPO = {
  name: "gadget",
  description: "A useful gadget",
  stargazers_count: 1200,
  forks_count: 34,
  subscribers_count: 5,
  license: { name: "MIT License" },
  pushed_at: "2026-01-02T09:00:00Z",
  topics: ["cli", "terminal"],
  homepage: "https://gadget.example",
  html_url: "https://github.com/acme/gadget",
  default_branch: "main",
};

const FILE = {
  type: "file",
  name: "a #1.md",
  size: 7,
  sha: "file-sha",
  encoding: "base64",
  content: base64("Read me"),
  download_url: "https://raw.githubusercontent.com/acme/gadget/feature/1/docs/a%20%231.md",
  html_url: "https://github.com/acme/gadget/blob/feature/1/docs/a%20%231.md",
};

const COMMIT = {
  sha: "c0ffee",
  html_url: "https://github.com/acme/gadget/commit/c0ffee",
  commit: {
    message: "Fix the parser\n\nIt stopped at the first quote.",
    author: { name: "Ada", date: "2026-01-02T09:00:00Z" },
  },
  author: { avatar_url: "https://avatars.githubusercontent.com/u/101" },
};

const GADGET = "owner=acme&repo=gadget";

/** Ada's tag on Bob's repo. Bob must never see it. */
const ADAS_TAG_ON_BOBS_REPO = "INSERT INTO RepoTag (id, repoId, tagId) VALUES ('label-bob-rust', 'repo-bob', 'tag-rust')";

/** repo-beta as a fork that a sync checked, with a release. */
const BETA_IS_A_FORK = "UPDATE Repo SET isFork = 1, source = 'fork', parentFullName = 'upstream/beta', behindBy = 4, aheadBy = 1, forkCheckedAt = '2026-01-03T09:00:00.000+00:00', latestRelease = 'v1.2.0' WHERE id = 'repo-beta'";
const FILE_PATH = `/api/pages/viewer/file?${GADGET}&branch=feature%2F1&path=docs%2Fa%20%231.md`;
const GITHUB_FILE = "/repos/acme/gadget/contents/docs%2Fa%20%231.md?ref=feature%2F1";

/** The endpoints that each load one page of the UI. */
export const pageCases: ContractCase[] = [
  {
    handler: "GET /api/pages/dashboard",
    kind: "success",
    name: "repos by latest activity, with their tags",
    path: "/api/pages/dashboard",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/dashboard",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/dashboard",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "other-user",
    name: "its owner sees only their own tags on a repo",
    as: "user-bob",
    path: "/api/pages/dashboard",
    sql: [ADAS_TAG_ON_BOBS_REPO],
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/dashboard?userId=user-bob",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "success",
    name: "nothing saved yet",
    path: "/api/pages/dashboard",
    sql: ["DELETE FROM Repo WHERE userId = 'user-ada'"],
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "success",
    name: "a fork with how far it is behind and ahead, and its latest release",
    path: "/api/pages/dashboard",
    sql: [BETA_IS_A_FORK],
  },

  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "success",
    name: "the branch to merge into",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
    upstream: [github("/repos/acme/gadget", { name: "gadget", default_branch: "trunk" })],
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "signed-out",
    name: "signed out",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget")],
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "other-user",
    name: "a repo that GitHub refuses to show the user",
    as: "user-bob",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
    upstream: [
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/gadget",
        reply: { status: 403, json: { message: "Resource not accessible by integration" } },
      },
    ],
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "bad-input",
    name: "no repo",
    path: "/api/pages/viewer/new-pull-request?owner=acme",
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "bad-input",
    name: "a name that no repo can have",
    path: "/api/pages/viewer/new-pull-request?owner=acme&repo=..",
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "bad-input",
    name: "a name with a space",
    path: "/api/pages/viewer/new-pull-request?owner=acme&repo=gad%20get",
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "bad-input",
    name: "a name with a slash",
    path: "/api/pages/viewer/new-pull-request?owner=acme&repo=gadget%2Fissues",
  },

  {
    handler: "GET /api/pages/viewer/overview",
    kind: "success",
    name: "a repo and its README",
    path: `/api/pages/viewer/overview?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget", REPO),
      github("/repos/acme/gadget/readme", { encoding: "base64", content: base64("# Gadget") }),
    ],
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "success",
    name: "a repo without a README or details",
    path: `/api/pages/viewer/overview?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget", {
        ...REPO,
        description: null,
        license: null,
        pushed_at: null,
        topics: [],
        homepage: "",
      }),
      hidden("/repos/acme/gadget/readme"),
    ],
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "signed-out",
    name: "signed out",
    path: `/api/pages/viewer/overview?${GADGET}`,
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/pages/viewer/overview?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget"), hidden("/repos/acme/gadget/readme")],
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "other-user",
    name: "a repo that GitHub refuses to show the user",
    as: "user-bob",
    path: `/api/pages/viewer/overview?${GADGET}`,
    upstream: [
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/gadget",
        reply: { status: 403, json: { message: "Resource not accessible by integration" } },
      },
      hidden("/repos/acme/gadget/readme"),
    ],
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "bad-input",
    name: "no repo",
    path: "/api/pages/viewer/overview?owner=acme",
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "bad-input",
    name: "a name with a space",
    path: "/api/pages/viewer/overview?owner=acme&repo=gad%20get",
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "bad-input",
    name: "a name with a slash",
    path: "/api/pages/viewer/overview?owner=acme&repo=gadget%2Fissues",
  },
  {
    handler: "GET /api/pages/viewer/overview",
    kind: "bad-input",
    name: "a name that no repo can have",
    path: "/api/pages/viewer/overview?owner=acme&repo=..",
  },

  {
    handler: "GET /api/pages/viewer/file",
    kind: "success",
    name: "a text file",
    path: FILE_PATH,
    upstream: [github(GITHUB_FILE, FILE)],
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "success",
    name: "an image without its bytes",
    path: `/api/pages/viewer/file?${GADGET}&branch=main&path=logo.png`,
    upstream: [github("/repos/acme/gadget/contents/logo.png?ref=main", { ...FILE, name: "logo.png" })],
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "success",
    name: "a folder",
    path: `/api/pages/viewer/file?${GADGET}&branch=main&path=docs`,
    upstream: [github("/repos/acme/gadget/contents/docs?ref=main", [FILE])],
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "success",
    name: "a name with percent, accents and question marks, on a branch with a hash",
    path: `/api/pages/viewer/file?${GADGET}&branch=feature%2F%231&path=${encodeURIComponent("docs/100% café #?.md")}`,
    upstream: [
      github("/repos/acme/gadget/contents/docs%2F100%25%20caf%C3%A9%20%23%3F.md?ref=feature%2F%231", {
        ...FILE,
        name: "100% café #?.md",
        content: base64('const a = "é";\n'),
      }),
    ],
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "success",
    name: "a file of more than 1 MB, without its text",
    path: `/api/pages/viewer/file?${GADGET}&branch=main&path=big.bin`,
    upstream: [
      github("/repos/acme/gadget/contents/big.bin?ref=main", { ...FILE, name: "big.bin", encoding: "none", content: "" }),
    ],
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "signed-out",
    name: "signed out",
    path: FILE_PATH,
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "other-user",
    name: "a file that GitHub hides from the user",
    as: "user-bob",
    path: FILE_PATH,
    upstream: [hidden(GITHUB_FILE)],
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "bad-input",
    name: "no branch",
    path: `/api/pages/viewer/file?${GADGET}&path=README.md`,
  },
  {
    handler: "GET /api/pages/viewer/file",
    kind: "bad-input",
    name: "a path that would leave the repo",
    path: `/api/pages/viewer/file?${GADGET}&branch=main&path=docs%2F..%2F..%2F..`,
  },

  {
    handler: "GET /api/pages/viewer/branches",
    kind: "success",
    name: "the default branch first and the others by name",
    path: `/api/pages/viewer/branches?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget", REPO),
      github("/repos/acme/gadget/branches?per_page=100", [
        { name: "release/2", protected: true },
        { name: "main", protected: true },
        { name: "feature/1", protected: false },
      ]),
    ],
  },
  {
    handler: "GET /api/pages/viewer/branches",
    kind: "signed-out",
    name: "signed out",
    path: `/api/pages/viewer/branches?${GADGET}`,
  },
  {
    handler: "GET /api/pages/viewer/branches",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/pages/viewer/branches?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget"), hidden("/repos/acme/gadget/branches?per_page=100")],
  },
  {
    handler: "GET /api/pages/viewer/branches",
    kind: "bad-input",
    name: "no owner",
    path: "/api/pages/viewer/branches?repo=gadget",
  },

  {
    handler: "GET /api/pages/viewer/commits",
    kind: "success",
    name: "the latest commits",
    path: `/api/pages/viewer/commits?${GADGET}`,
    upstream: [
      github("/repos/acme/gadget/commits?per_page=30", [
        COMMIT,
        { ...COMMIT, sha: "beef", commit: { message: "Start", author: null }, author: null },
      ]),
    ],
  },
  {
    handler: "GET /api/pages/viewer/commits",
    kind: "success",
    name: "the commits of one file",
    path: `/api/pages/viewer/commits?${GADGET}&path=docs%2Fa%20%231.md`,
    upstream: [github("/repos/acme/gadget/commits?path=docs%2Fa%20%231.md&per_page=30", [COMMIT])],
  },
  {
    handler: "GET /api/pages/viewer/commits",
    kind: "signed-out",
    name: "signed out",
    path: `/api/pages/viewer/commits?${GADGET}`,
  },
  {
    handler: "GET /api/pages/viewer/commits",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/pages/viewer/commits?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget/commits?per_page=30")],
  },
  {
    handler: "GET /api/pages/viewer/commits",
    kind: "bad-input",
    name: "no owner or repo",
    path: "/api/pages/viewer/commits",
  },

  {
    handler: "GET /api/pages/viewer/graph",
    kind: "success",
    name: "the commits of a saved repo, laid out on the first visit",
    path: "/api/pages/viewer/graph?owner=acme&repo=alpha",
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/viewer/graph?owner=acme&repo=alpha",
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "other-user",
    name: "another user's repo",
    as: "user-bob",
    path: "/api/pages/viewer/graph?owner=acme&repo=alpha",
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "bad-input",
    name: "a repo that is not saved",
    path: "/api/pages/viewer/graph?owner=acme&repo=missing",
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "bad-input",
    name: "no owner or repo",
    path: "/api/pages/viewer/graph",
  },

  {
    handler: "GET /api/pages/repos",
    kind: "success",
    name: "repos by latest activity, with their tags",
    path: "/api/pages/repos",
  },
  {
    handler: "GET /api/pages/repos",
    kind: "success",
    name: "a fork with how far it is behind and ahead, and its latest release",
    path: "/api/pages/repos",
    sql: [BETA_IS_A_FORK],
  },
  {
    handler: "GET /api/pages/repos",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/repos",
  },
  {
    handler: "GET /api/pages/repos",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/repos",
  },
  {
    handler: "GET /api/pages/repos",
    kind: "other-user",
    name: "its owner sees only their own tags on a repo",
    as: "user-bob",
    path: "/api/pages/repos",
    sql: [ADAS_TAG_ON_BOBS_REPO],
  },
  {
    handler: "GET /api/pages/repos",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/repos?userId=user-bob",
  },

  {
    handler: "GET /api/pages/repos/[id]",
    kind: "success",
    name: "with the tags and collections to choose from",
    path: "/api/pages/repos/repo-alpha",
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "success",
    name: "an archived fork with notes, a homepage and its latest release",
    path: "/api/pages/repos/repo-beta",
    sql: [
      BETA_IS_A_FORK,
      "UPDATE Repo SET isArchived = 1, homepage = 'https://beta.example', openIssuesCount = 2, notes = 'Read the docs first', latestReleaseAt = '2026-01-03T09:00:00.000+00:00' WHERE id = 'repo-beta'",
      "INSERT INTO RepoTag (id, repoId, tagId) VALUES ('label-beta-archive', 'repo-beta', 'tag-archive'), ('label-beta-rust', 'repo-beta', 'tag-rust')",
      "INSERT INTO RepoCollection (id, repoId, collectionId) VALUES ('link-beta-later', 'repo-beta', 'collection-later')",
    ],
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/repos/repo-alpha",
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/pages/repos/repo-bob",
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "other-user",
    name: "its owner sees only their own tags and collections on it",
    as: "user-bob",
    path: "/api/pages/repos/repo-bob",
    sql: [ADAS_TAG_ON_BOBS_REPO],
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/pages/repos/missing",
  },

  {
    handler: "GET /api/pages/collections",
    kind: "success",
    name: "last updated first, with repo counts",
    path: "/api/pages/collections",
  },
  {
    handler: "GET /api/pages/collections",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/collections",
  },
  {
    handler: "GET /api/pages/collections",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/collections",
  },
  {
    handler: "GET /api/pages/collections",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/collections?userId=user-bob",
  },

  {
    handler: "GET /api/pages/collections/[id]",
    kind: "success",
    name: "with its repos and their tags",
    path: "/api/pages/collections/collection-work",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "success",
    name: "empty",
    path: "/api/pages/collections/collection-later",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/collections/collection-work",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/pages/collections/collection-bob",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "other-user",
    name: "only public details of another user's repo in it",
    path: "/api/pages/collections/collection-older",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "other-user",
    name: "only the user's own tags on a repo in it",
    // An earlier import put Bob's tag on a repo that Ada saved first.
    sql: ["INSERT INTO RepoTag (id, repoId, tagId) VALUES ('label-alpha-bob', 'repo-alpha', 'tag-bob')"],
    path: "/api/pages/collections/collection-work",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/pages/collections/missing",
  },

  {
    handler: "GET /api/pages/projects",
    kind: "success",
    name: "pinned first, without archived ones",
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "success",
    name: "at most three repos of each, also another user's",
    sql: [
      `INSERT INTO ProjectRepo (id, projectId, repoId, status, sortOrder, createdAt, updatedAt)
       VALUES ('member-site-bob', 'project-site', 'repo-bob', 'deprecated', 2,
               '2026-01-01T09:00:00.000+00:00', '2026-01-02T09:00:00.000+00:00')`,
      `INSERT INTO ProjectRepo (id, projectId, repoId, status, sortOrder, createdAt, updatedAt)
       VALUES ('member-docs-bob', 'project-docs', 'repo-bob', 'using', 1,
               '2026-01-01T09:00:00.000+00:00', '2026-01-02T09:00:00.000+00:00')`,
      `INSERT INTO ProjectRepo (id, projectId, repoId, status, sortOrder, createdAt, updatedAt)
       VALUES ('member-docs-alpha', 'project-docs', 'repo-alpha', 'planned', 2,
               '2026-01-01T09:00:00.000+00:00', '2026-01-02T09:00:00.000+00:00')`,
    ],
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/projects?userId=user-bob",
  },

  {
    handler: "GET /api/pages/projects/[id]",
    kind: "success",
    name: "with its repos in order",
    path: "/api/pages/projects/project-site",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "success",
    name: "empty",
    path: "/api/pages/projects/project-pinned",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/projects/project-site",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "other-user",
    name: "only public details of another user's repo in it, counted in the user's own projects",
    sql: [
      `INSERT INTO ProjectRepo (id, projectId, repoId, status, sortOrder, createdAt, updatedAt)
       VALUES ('member-site-bob', 'project-site', 'repo-bob', 'deprecated', 2,
               '2026-01-01T09:00:00.000+00:00', '2026-01-02T09:00:00.000+00:00')`,
      `INSERT INTO ProjectRepo (id, projectId, repoId, status, sortOrder, createdAt, updatedAt)
       VALUES ('member-docs-bob', 'project-docs', 'repo-bob', 'using', 1,
               '2026-01-01T09:00:00.000+00:00', '2026-01-02T09:00:00.000+00:00')`,
    ],
    path: "/api/pages/projects/project-site",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/pages/projects/project-bob",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/pages/projects/missing",
  },

  {
    handler: "GET /api/pages/compare",
    kind: "success",
    name: "repos by stars, and saved comparisons",
    path: "/api/pages/compare",
  },
  {
    handler: "GET /api/pages/compare",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/compare",
  },
  {
    handler: "GET /api/pages/compare",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/compare",
  },
  {
    handler: "GET /api/pages/compare",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/compare?userId=user-bob",
  },
];
