import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";
import { answer, github, hidden, nextPage, rateLimited, refused, tokenRefused } from "./github-stubs";

// Imports: the user's starred, owned and forked repos, the latest release of each saved
// repo, the people the user follows on GitHub, and one repo by its name. A repo is saved
// once for each user, so two users who import the same repo each get an entry of their
// own, with their own notes, tags and collections.

/** A repo as GitHub lists it in `/user/starred` and `/user/repos`. */
const listed = (id: number, fullName: string, rest: { [key: string]: Json } = {}): Json => {
  const [owner, name] = fullName.split("/");
  return {
    id,
    name,
    full_name: fullName,
    owner: { login: owner },
    description: `From GitHub: ${name}`,
    html_url: `https://github.com/${fullName}`,
    homepage: "",
    language: "Go",
    stargazers_count: 50,
    forks_count: 5,
    open_issues_count: 1,
    archived: false,
    fork: false,
    pushed_at: "2026-12-01T08:30:00Z",
    topics: [],
    ...rest,
  };
};

const STARRED = "/user/starred?per_page=100&sort=updated&direction=desc";
const OWNED = "/user/repos?per_page=100&type=owner&sort=updated&direction=desc";
const FORKED = "/user/repos?per_page=100&type=forks&sort=updated&direction=desc";
const FOLLOWING = "/user/following?per_page=100";

const stars = (json: Json, headers?: Record<string, string>): Stub => github(STARRED, json, headers);

/** A repo saved by Ada with GitHub ID 2001, changed before her other repos. */
const ADAS_GADGET = `INSERT INTO Repo (id, githubId, fullName, name, owner, url, source, userId, updatedAt)
  VALUES ('repo-gadget', 2001, 'acme/gadget', 'gadget', 'acme', 'https://github.com/acme/gadget', 'star', 'user-ada', '2025-12-01T09:00:00.000+00:00')`;

/** A release as GitHub's `GET /repos/{owner}/{repo}/releases/latest` describes it. */
const release = (tag: string, publishedAt: string | null): Json => ({
  tag_name: tag,
  name: `Release ${tag}`,
  published_at: publishedAt,
  html_url: `https://github.com/acme/alpha/releases/tag/${tag}`,
});

const latest = (fullName: string) => `/repos/${fullName}/releases/latest`;

/** A fork of Ada's, and its parent, as `GET /repos/{owner}/{repo}` describes them. */
const FORK_DETAILS = {
  ...(listed(3001, "ada/gadget", { fork: true }) as { [key: string]: Json }),
  default_branch: "main",
  parent: { full_name: "acme/gadget", default_branch: "trunk" },
};

/** A repo as GitHub's `GET /repos/{owner}/{repo}` describes it. */
const DETAILS = {
  ...(listed(2001, "acme/gadget", { topics: ["cli", "tools"], homepage: "https://gadget.dev" }) as {
    [key: string]: Json;
  }),
  default_branch: "main",
};

const person = (login: string, id: number): Json => ({ login, id, type: "User" });

export const importCases: ContractCase[] = [
  // Starred repos. Owned and forked repos are read and saved the same way.
  {
    handler: "POST /api/import/stars",
    kind: "success",
    name: "saves the repos of every page with their topics as tags, and refreshes the user's own",
    path: "/api/import/stars",
    upstream: [
      stars(
        [
          listed(1001, "acme/alpha", { topics: ["rust", "cli"], stargazers_count: 99, homepage: "https://alpha.dev" }),
          listed(2001, "acme/gadget", { topics: ["CLI", "tools"], description: null, language: null }),
        ],
        nextPage(`${STARRED}&page=2`),
      ),
      github(`${STARRED}&page=2`, [listed(2002, "acme/widget", { archived: true, pushed_at: null })]),
    ],
  },
  {
    handler: "POST /api/import/stars",
    kind: "success",
    name: "nothing starred",
    path: "/api/import/stars",
    upstream: [stars([])],
  },
  {
    handler: "POST /api/import/stars",
    kind: "success",
    name: "keeps going through a rate limit",
    path: "/api/import/stars",
    upstream: [{ ...rateLimited(STARRED), times: 1 }, stars([listed(2001, "acme/gadget")])],
  },
  { handler: "POST /api/import/stars", kind: "signed-out", name: "signed out", path: "/api/import/stars" },
  {
    handler: "POST /api/import/stars",
    kind: "other-user",
    name: "a repo another user saved gets an entry of the user's own",
    path: "/api/import/stars",
    upstream: [stars([listed(1003, "bobs/gamma", { topics: ["bob"] })])],
  },
  {
    handler: "POST /api/import/stars",
    kind: "other-user",
    name: "another user's import leaves the user's entries alone",
    as: "user-bob",
    path: "/api/import/stars",
    upstream: [stars([listed(1003, "bobs/gamma", { stargazers_count: 7 })])],
  },
  {
    handler: "POST /api/import/stars",
    kind: "bad-input",
    name: "ignores a body naming another user",
    path: "/api/import/stars",
    json: { userId: "user-bob" },
    upstream: [stars([listed(2001, "acme/gadget")])],
  },
  {
    handler: "POST /api/import/stars",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts",
    path: "/api/import/stars",
    upstream: [tokenRefused(STARRED)],
  },
  {
    handler: "POST /api/import/stars",
    kind: "bad-input",
    name: "a user without a GitHub token",
    path: "/api/import/stars",
    sql: ["UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'"],
  },

  {
    handler: "POST /api/import/owned",
    kind: "success",
    name: "saves the user's own repos",
    path: "/api/import/owned",
    upstream: [
      github(OWNED, [listed(3002, "ada/notes", { topics: ["rust"] })], nextPage(`${OWNED}&page=2`)),
      github(`${OWNED}&page=2`, [listed(1002, "acme/beta")]),
    ],
  },
  { handler: "POST /api/import/owned", kind: "signed-out", name: "signed out", path: "/api/import/owned" },
  {
    handler: "POST /api/import/owned",
    kind: "other-user",
    name: "a repo another user saved gets an entry of the user's own",
    path: "/api/import/owned",
    upstream: [github(OWNED, [listed(1003, "bobs/gamma")])],
  },
  {
    handler: "POST /api/import/owned",
    kind: "bad-input",
    name: "ignores a body naming another user",
    path: "/api/import/owned",
    json: { userId: "user-bob" },
    upstream: [github(OWNED, [])],
  },

  {
    handler: "POST /api/import/forks",
    kind: "success",
    name: "saves the user's forks with how far each is from its parent",
    path: "/api/import/forks",
    upstream: [
      github(FORKED, [listed(3001, "ada/gadget", { fork: true }), listed(3003, "ada/plain")]),
      github("/repos/ada/gadget", FORK_DETAILS),
      github("/repos/acme/gadget/compare/trunk...ada:main", { behind_by: 3, ahead_by: 1 }),
    ],
  },
  {
    handler: "POST /api/import/forks",
    kind: "success",
    name: "a fork whose parent can't be compared",
    path: "/api/import/forks",
    upstream: [
      github(FORKED, [listed(3001, "ada/gadget", { fork: true })]),
      github("/repos/ada/gadget", FORK_DETAILS),
      hidden("/repos/acme/gadget/compare/trunk...ada:main"),
    ],
  },
  { handler: "POST /api/import/forks", kind: "signed-out", name: "signed out", path: "/api/import/forks" },
  {
    handler: "POST /api/import/forks",
    kind: "other-user",
    name: "a fork another user saved gets an entry of the user's own",
    path: "/api/import/forks",
    upstream: [
      github(FORKED, [listed(1003, "bobs/gamma", { fork: true })]),
      github("/repos/bobs/gamma", { ...(listed(1003, "bobs/gamma", { fork: true }) as { [key: string]: Json }), parent: null }),
    ],
  },
  {
    handler: "POST /api/import/forks",
    kind: "bad-input",
    name: "ignores a body naming another user",
    path: "/api/import/forks",
    json: { userId: "user-bob" },
    upstream: [github(FORKED, [])],
  },

  {
    handler: "POST /api/import/releases",
    kind: "success",
    name: "the latest release of each saved repo, and which have none",
    path: "/api/import/releases",
    upstream: [
      github(latest("acme/alpha"), release("v2.0.0", "2026-11-30T12:00:00Z")),
      hidden(latest("acme/beta")),
    ],
  },
  {
    handler: "POST /api/import/releases",
    kind: "success",
    name: "repos never checked first, then the oldest checked, up to the limit",
    path: "/api/import/releases",
    json: { limit: 2 },
    sql: [
      "UPDATE Repo SET latestRelease = 'v1', latestReleaseAt = '2026-01-01T09:00:00.000+00:00' WHERE id = 'repo-alpha'",
      ADAS_GADGET,
    ],
    upstream: [github(latest("acme/gadget"), release("v0.1.0", null)), refused(latest("acme/beta"))],
  },
  { handler: "POST /api/import/releases", kind: "signed-out", name: "signed out", path: "/api/import/releases" },
  {
    handler: "POST /api/import/releases",
    kind: "other-user",
    name: "only the user's own repos",
    as: "user-bob",
    path: "/api/import/releases",
    upstream: [github(latest("bobs/gamma"), release("v9", "2026-11-01T00:00:00Z"))],
  },
  {
    handler: "POST /api/import/releases",
    kind: "bad-input",
    name: "a limit that is not a number",
    path: "/api/import/releases",
    json: { limit: "all" },
    upstream: [hidden(latest("acme/alpha")), hidden(latest("acme/beta"))],
  },
  {
    handler: "POST /api/import/releases",
    kind: "bad-input",
    name: "a user without a GitHub token",
    path: "/api/import/releases",
    sql: ["UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'"],
  },

  {
    handler: "POST /api/import/following",
    kind: "success",
    name: "saves the people the user follows from every page",
    path: "/api/import/following",
    upstream: [
      github(FOLLOWING, [person("grace", 201), person("hopper", 202)], nextPage(`${FOLLOWING}&page=2`)),
      github(`${FOLLOWING}&page=2`, [person("ritchie", 203)]),
    ],
  },
  {
    handler: "POST /api/import/following",
    kind: "success",
    name: "nobody followed",
    path: "/api/import/following",
    upstream: [github(FOLLOWING, [])],
  },
  { handler: "POST /api/import/following", kind: "signed-out", name: "signed out", path: "/api/import/following" },
  {
    handler: "POST /api/import/following",
    kind: "other-user",
    name: "someone another user saved",
    path: "/api/import/following",
    upstream: [github(FOLLOWING, [person("margaret", 204)])],
  },
  {
    handler: "POST /api/import/following",
    kind: "bad-input",
    name: "GitHub refuses the list",
    path: "/api/import/following",
    upstream: [refused(FOLLOWING)],
  },

  {
    handler: "POST /api/repos/import-single",
    kind: "success",
    name: "saves a repo by its name",
    path: "/api/repos/import-single",
    json: { fullName: "acme/gadget" },
    upstream: [github("/repos/acme/gadget", DETAILS)],
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "success",
    name: "saves and stars a repo",
    path: "/api/repos/import-single",
    json: { fullName: "acme/gadget", star: true },
    upstream: [github("/repos/acme/gadget", DETAILS), answer("PUT", "/user/starred/acme/gadget", null, { status: 204 })],
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "success",
    name: "the user's own entry without asking GitHub",
    path: "/api/repos/import-single",
    json: { fullName: "acme/alpha", star: true },
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "signed-out",
    name: "signed out",
    path: "/api/repos/import-single",
    json: { fullName: "acme/gadget" },
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "other-user",
    name: "a repo another user saved gets an entry of the user's own",
    path: "/api/repos/import-single",
    json: { fullName: "bobs/gamma" },
    upstream: [github("/repos/bobs/gamma", { ...(listed(1003, "bobs/gamma") as { [key: string]: Json }), topics: ["bob"] })],
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    path: "/api/repos/import-single",
    json: { fullName: "bobs/secret" },
    upstream: [hidden("/repos/bobs/secret")],
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "bad-input",
    name: "no fullName",
    path: "/api/repos/import-single",
    json: { star: true },
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "bad-input",
    name: "a fullName that is not owner/name",
    path: "/api/repos/import-single",
    json: { fullName: "acme/gadget/extra" },
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/repos/import-single",
    text: "{",
  },
  {
    handler: "POST /api/repos/import-single",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts",
    path: "/api/repos/import-single",
    json: { fullName: "acme/gadget" },
    upstream: [tokenRefused("/repos/acme/gadget")],
  },
];
