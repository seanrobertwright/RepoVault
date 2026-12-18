import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";
import { answer, github, graphql, hidden, nextPage, rateLimited, tokenRefused } from "./github-stubs";

// People: the saved list of people the user follows, searching GitHub's users, a
// profile, its contribution calendar, and who follows the user. The saved list is the
// user's own data; the rest is GitHub's, as it answers the user's token.

const avatar = (id: number) => `https://avatars.githubusercontent.com/u/${id}`;

const profile = (login: string, id: number, rest: { [key: string]: Json } = {}): Json => ({
  login,
  id,
  avatar_url: avatar(id),
  html_url: `https://github.com/${login}`,
  type: "User",
  name: `${login[0].toUpperCase()}${login.slice(1)}`,
  company: "Acme",
  blog: "",
  location: "London",
  email: null,
  bio: null,
  public_repos: 12,
  followers: 340,
  following: 5,
  ...rest,
});

const follower = (login: string, id: number): Json => ({ login, id, avatar_url: avatar(id), type: "User" });

/** GitHub's answer to following or unfollowing someone: 204 and no body. */
const noContent = (method: string, path: string): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { status: 204 },
});

/** A repo of Ada's, owned by `owner`, so that its owner may be suggested. */
const adasRepo = (id: string, githubId: number, owner: string) =>
  `INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, updatedAt)
   VALUES ('${id}', ${githubId}, '${owner}/tool', 'tool', '${owner}', 'https://github.com/${owner}/tool', 'user-ada', '2026-01-02T09:00:00.000+00:00')`;

const CALENDAR = {
  data: {
    user: {
      contributionsCollection: {
        contributionCalendar: {
          totalContributions: 7,
          weeks: [
            {
              contributionDays: [
                { date: "2026-01-04", contributionCount: 0, color: "#ebedf0" },
                { date: "2026-01-05", contributionCount: 3, color: "#40c463" },
              ],
            },
            { contributionDays: [{ date: "2026-01-11", contributionCount: 4, color: "#30a14e" }] },
          ],
        },
      },
    },
  },
};

const PINNED = {
  data: {
    user: {
      pinnedItems: {
        nodes: [
          {
            name: "compiler",
            description: "The first compiler",
            stargazerCount: 1952,
            primaryLanguage: { name: "COBOL", color: "#ff0000" },
          },
          { name: "notes", description: null, stargazerCount: 0, primaryLanguage: null },
        ],
      },
    },
  },
};

const noUser = (login: string) => ({
  data: { user: null },
  errors: [
    { type: "NOT_FOUND", path: ["user"], message: `Could not resolve to a User with the login of '${login}'.` },
  ],
});

export const peopleCases: ContractCase[] = [
  {
    handler: "GET /api/user-vault",
    kind: "success",
    name: "the saved people, the latest first",
    path: "/api/user-vault",
  },
  { handler: "GET /api/user-vault", kind: "signed-out", name: "signed out", path: "/api/user-vault" },
  {
    handler: "GET /api/user-vault",
    kind: "other-user",
    name: "only the user's own",
    as: "user-bob",
    path: "/api/user-vault",
  },
  {
    handler: "GET /api/user-vault",
    kind: "bad-input",
    name: "ignores a parameter naming another user",
    path: "/api/user-vault?userId=user-bob",
  },
  {
    handler: "POST /api/user-vault",
    kind: "success",
    name: "follows someone on GitHub and saves them",
    path: "/api/user-vault",
    json: { login: "hopper" },
    upstream: [noContent("PUT", "/user/following/hopper")],
  },
  {
    handler: "POST /api/user-vault",
    kind: "success",
    name: "someone already saved keeps their row",
    path: "/api/user-vault",
    json: { login: "grace" },
    upstream: [noContent("PUT", "/user/following/grace")],
  },
  {
    handler: "POST /api/user-vault",
    kind: "success",
    name: "saves them when GitHub refuses to follow them",
    path: "/api/user-vault",
    json: { login: "ghost" },
    upstream: [hidden("/user/following/ghost", "PUT")],
  },
  { handler: "POST /api/user-vault", kind: "signed-out", name: "signed out", path: "/api/user-vault", json: { login: "hopper" } },
  {
    handler: "POST /api/user-vault",
    kind: "other-user",
    name: "someone another user saved",
    path: "/api/user-vault",
    json: { login: "margaret" },
    upstream: [noContent("PUT", "/user/following/margaret")],
  },
  { handler: "POST /api/user-vault", kind: "bad-input", name: "no login", path: "/api/user-vault", json: {} },
  {
    handler: "POST /api/user-vault",
    kind: "bad-input",
    name: "a login that is not text",
    path: "/api/user-vault",
    json: { login: 5 },
  },
  { handler: "POST /api/user-vault", kind: "bad-input", name: "malformed JSON", path: "/api/user-vault", text: "{" },
  {
    handler: "POST /api/user-vault",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts, which is forgotten",
    path: "/api/user-vault",
    json: { login: "hopper" },
    upstream: [tokenRefused("/user/following/hopper", "PUT")],
  },
  {
    handler: "DELETE /api/user-vault",
    kind: "success",
    name: "unfollows someone on GitHub and forgets them",
    path: "/api/user-vault?login=grace",
    upstream: [noContent("DELETE", "/user/following/grace")],
  },
  { handler: "DELETE /api/user-vault", kind: "signed-out", name: "signed out", path: "/api/user-vault?login=grace" },
  {
    handler: "DELETE /api/user-vault",
    kind: "other-user",
    name: "someone only another user saved",
    path: "/api/user-vault?login=margaret",
    upstream: [noContent("DELETE", "/user/following/margaret")],
  },
  { handler: "DELETE /api/user-vault", kind: "bad-input", name: "no login", path: "/api/user-vault" },
  {
    handler: "GET /api/github/users",
    kind: "success",
    name: "searches GitHub's users",
    path: "/api/github/users?search=gra",
    upstream: [
      github("/search/users?q=gra&per_page=10", {
        total_count: 2,
        incomplete_results: false,
        items: [follower("grace", 201), { ...(follower("graham", 202) as object), name: "", score: 1 }],
      }),
    ],
  },
  {
    handler: "GET /api/github/users",
    kind: "success",
    name: "a search of one letter asks nobody",
    path: "/api/github/users?search=g",
  },
  {
    handler: "GET /api/github/users",
    kind: "success",
    name: "a profile with its pinned repos",
    path: "/api/github/users?login=grace",
    upstream: [github("/users/grace", profile("grace", 201)), graphql("pinnedItems", PINNED)],
  },
  {
    handler: "GET /api/github/users",
    kind: "success",
    name: "a profile whose pinned repos GitHub doesn't give",
    path: "/api/github/users?login=grace",
    upstream: [
      github("/users/grace", profile("grace", 201, { company: null, location: null, bio: "Admiral" })),
      graphql("pinnedItems", noUser("grace")),
    ],
  },
  {
    handler: "GET /api/github/users",
    kind: "success",
    name: "suggests the owners of saved repos whom the user hasn't saved",
    path: "/api/github/users?suggest=true",
    sql: [adasRepo("repo-grace", 2001, "grace"), adasRepo("repo-hopper", 2002, "hopper"), adasRepo("repo-ghost", 2003, "ghost")],
    upstream: [
      github("/users/acme", profile("acme", 301, { type: "Organization", bio: "We make things" })),
      github("/users/hopper", profile("hopper", 302)),
      hidden("/users/ghost"),
    ],
  },
  { handler: "GET /api/github/users", kind: "signed-out", name: "signed out", path: "/api/github/users?search=gra" },
  {
    handler: "GET /api/github/users",
    kind: "other-user",
    name: "suggests only from the user's own repos",
    as: "user-bob",
    path: "/api/github/users?suggest=true",
    upstream: [github("/users/bobs", profile("bobs", 303))],
  },
  {
    handler: "GET /api/github/users",
    kind: "other-user",
    name: "a profile GitHub doesn't have",
    path: "/api/github/users?login=ghost",
    upstream: [hidden("/users/ghost")],
  },
  { handler: "GET /api/github/users", kind: "bad-input", name: "no parameter", path: "/api/github/users" },
  {
    handler: "GET /api/github/users",
    kind: "bad-input",
    name: "suggest that is not true",
    path: "/api/github/users?suggest=yes",
  },
  {
    handler: "GET /api/github/users",
    kind: "bad-input",
    name: "a search that GitHub refuses",
    path: "/api/github/users?search=type%3Anope",
    upstream: [
      answer("GET", "/search/users?q=type%3Anope&per_page=10", { message: "Validation Failed" }, { status: 422 }),
    ],
  },
  {
    handler: "GET /api/github/users/followers",
    kind: "success",
    name: "every page of followers, with whom the user follows back",
    path: "/api/github/users/followers",
    upstream: [
      github(
        "/user/followers?per_page=100",
        [follower("grace", 201), follower("hopper", 302)],
        nextPage("/user/followers?per_page=100&page=2"),
      ),
      github("/user/followers?per_page=100&page=2", [follower("linus", 204)]),
      github(
        "/user/following?per_page=100",
        [follower("grace", 201)],
        nextPage("/user/following?per_page=100&page=2"),
      ),
      github("/user/following?per_page=100&page=2", [follower("linus", 204)]),
    ],
  },
  {
    handler: "GET /api/github/users/followers",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/users/followers",
  },
  {
    handler: "GET /api/github/users/followers",
    kind: "other-user",
    name: "another user's, which GitHub answers for their token",
    as: "user-bob",
    path: "/api/github/users/followers",
    upstream: [github("/user/followers?per_page=100", []), github("/user/following?per_page=100", [])],
  },
  {
    handler: "GET /api/github/users/followers",
    kind: "bad-input",
    name: "rate limited on a later page",
    path: "/api/github/users/followers",
    upstream: [
      github("/user/followers?per_page=100", [follower("grace", 201)], nextPage("/user/followers?per_page=100&page=2")),
      rateLimited("/user/followers?per_page=100&page=2"),
      github("/user/following?per_page=100", []),
    ],
  },
  {
    handler: "GET /api/github/users/[login]/contributions",
    kind: "success",
    name: "the contribution calendar",
    path: "/api/github/users/grace/contributions",
    upstream: [graphql("contributionsCollection", CALENDAR)],
  },
  {
    handler: "GET /api/github/users/[login]/contributions",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/users/grace/contributions",
  },
  {
    handler: "GET /api/github/users/[login]/contributions",
    kind: "other-user",
    name: "an organisation, which has no calendar",
    as: "user-bob",
    path: "/api/github/users/acme/contributions",
    upstream: [graphql("contributionsCollection", noUser("acme"))],
  },
  {
    handler: "GET /api/github/users/[login]/contributions",
    kind: "bad-input",
    name: "another GraphQL error",
    path: "/api/github/users/grace/contributions",
    upstream: [
      graphql("contributionsCollection", { data: null, errors: [{ message: "Something went wrong while executing your query." }] }),
    ],
  },
];
