import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// Saved repos: the list, notes, what GitHub says about a saved repo, starring and
// forking, recommendation feedback, dismissed recommendations and saving a repo from
// Scout. The tags and collections on a repo are in tags.ts and collections.ts, and the
// pages that show saved repos in pages.ts. Finding a thumbnail and keeping it is a GET
// that writes the repo's thumbnailUrl, so thumbnail.test.ts shows it.

const base64 = (text: string) => Buffer.from(text).toString("base64");

const github = (path: string, json: Json, method = "GET"): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { json },
});

/** What GitHub says about something that doesn't exist, or that the user may not see. */
const hidden = (path: string, method = "GET"): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { status: 404, json: { message: "Not Found" } },
});

/** GitHub refuses, without a rate limit. */
const refused = (path: string, method = "GET"): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { status: 403, json: { message: "Resource not accessible by integration" } },
});

/** GitHub's primary rate limit, with a reset that has passed. */
const rateLimited = (path: string, method: string): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: {
    status: 403,
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000" },
    json: { message: "API rate limit exceeded for user ID 101." },
  },
});

/** GitHub's `204 No Content`, its answer to a star that worked. */
const done = (path: string, method: string): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { status: 204 },
});

const README = {
  type: "file",
  name: "README.md",
  path: "README.md",
  sha: "readme-sha",
  size: 31,
  encoding: "base64",
  // GitHub breaks the text into lines.
  content: `${base64("# Alpha\n\n![logo](docs/logo.png)\n")}\n`,
  html_url: "https://github.com/acme/alpha/blob/main/README.md",
};

/** A repo as GitHub's `GET /repos/{owner}/{repo}` describes it, with every field it always sends. */
const GITHUB_REPO = {
  id: 1001,
  name: "alpha",
  full_name: "acme/alpha",
  owner: {
    login: "acme",
    avatar_url: "https://avatars.githubusercontent.com/u/7",
    html_url: "https://github.com/acme",
  },
  description: "About alpha",
  homepage: null,
  language: "Rust",
  stargazers_count: 12,
  forks_count: 3,
  watchers_count: 12,
  open_issues_count: 2,
  default_branch: "main",
  license: null,
  topics: [],
  created_at: "2025-01-01T09:00:00Z",
  updated_at: "2026-01-02T09:00:00Z",
  pushed_at: "2026-01-02T08:00:00Z",
  size: 120,
  archived: false,
  fork: false,
  is_template: false,
  has_wiki: true,
  has_pages: false,
  html_url: "https://github.com/acme/alpha",
  clone_url: "https://github.com/acme/alpha.git",
  ssh_url: "git@github.com:acme/alpha.git",
  network_count: 3,
  subscribers_count: 4,
};

/** A fork with a licence and topics, as its owner sees it. */
const GITHUB_FORK = {
  ...GITHUB_REPO,
  id: 7,
  name: "gadget",
  full_name: "ada/gadget",
  owner: {
    login: "ada",
    avatar_url: "https://avatars.githubusercontent.com/u/101",
    html_url: "https://github.com/ada",
  },
  homepage: "https://gadget.example",
  license: { key: "mit", name: "MIT License", spdx_id: "MIT" },
  topics: ["cli", "terminal"],
  fork: true,
  parent: { full_name: "acme/gadget" },
  permissions: { admin: true, maintain: true, push: true, triage: true, pull: true },
  html_url: "https://github.com/ada/gadget",
  clone_url: "https://github.com/ada/gadget.git",
  ssh_url: "git@github.com:ada/gadget.git",
};

/** What the Scout page sends for a suggested repo. */
const suggestion = (githubId: number, owner: string, name: string) => ({
  githubId,
  fullName: `${owner}/${name}`,
  name,
  owner,
  description: "Sent by the Scout page",
  url: `https://github.com/${owner}/${name}`,
  language: "Go",
  stargazersCount: 99,
  forksCount: 9,
});

/** Ada's tag on Bob's repo. Bob must never see it. */
const ADAS_TAG_ON_BOBS_REPO = "INSERT INTO RepoTag (id, repoId, tagId) VALUES ('label-bob-rust', 'repo-bob', 'tag-rust')";
const ADA_HAS_NO_TOKEN = "UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'";
const feedbackOf = (id: string, userId: string, repoFullName: string, feedback: string) =>
  `INSERT INTO RecommendationFeedback (id, userId, repoFullName, feedback, createdAt)
   VALUES ('${id}', '${userId}', '${repoFullName}', '${feedback}', '2026-01-01T09:00:00.000+00:00')`;
const dismissalOf = (id: string, userId: string, repoFullName: string) =>
  `INSERT INTO DismissedRepo (id, userId, repoFullName, createdAt)
   VALUES ('${id}', '${userId}', '${repoFullName}', '2026-01-01T09:00:00.000+00:00')`;

export const repoCases: ContractCase[] = [
  {
    handler: "GET /api/repos",
    kind: "success",
    name: "the first page, most stars first, with tags and collections",
    path: "/api/repos",
  },
  {
    handler: "GET /api/repos",
    kind: "success",
    name: "a second page",
    path: "/api/repos?page=2&limit=1",
  },
  {
    handler: "GET /api/repos",
    kind: "success",
    name: "searched by name, owner or description",
    path: "/api/repos?search=bet",
  },
  {
    handler: "GET /api/repos",
    kind: "success",
    name: "with a tag",
    path: "/api/repos?tagId=tag-rust",
  },
  {
    handler: "GET /api/repos",
    kind: "success",
    name: "in a collection",
    path: "/api/repos?collectionId=collection-work",
  },
  {
    handler: "GET /api/repos",
    kind: "success",
    name: "by language and source",
    path: "/api/repos?language=Rust&source=star",
    sql: ["UPDATE Repo SET source = 'fork' WHERE id = 'repo-beta'"],
  },
  { handler: "GET /api/repos", kind: "signed-out", name: "signed out", path: "/api/repos" },
  {
    handler: "GET /api/repos",
    kind: "other-user",
    name: "another user sees only their own, with only their own tags and collections",
    as: "user-bob",
    path: "/api/repos",
    sql: [ADAS_TAG_ON_BOBS_REPO],
  },
  {
    handler: "GET /api/repos",
    kind: "other-user",
    name: "another user's tag finds nothing",
    path: "/api/repos?tagId=tag-bob",
  },
  {
    handler: "GET /api/repos",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/repos?userId=user-bob",
  },
  {
    handler: "GET /api/repos",
    kind: "bad-input",
    name: "a page that is not a number",
    path: "/api/repos?page=two",
  },
  {
    handler: "GET /api/repos",
    kind: "bad-input",
    name: "a limit of zero",
    path: "/api/repos?limit=0",
  },
  {
    handler: "GET /api/repos",
    kind: "bad-input",
    name: "a limit above the most there can be on a page",
    path: "/api/repos?limit=20000",
  },

  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "success",
    name: "saves the notes",
    path: "/api/repos/repo-alpha/notes",
    json: { notes: "Look at the parser" },
  },
  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "success",
    name: "clears the notes",
    path: "/api/repos/repo-bob/notes",
    as: "user-bob",
    json: { notes: "" },
  },
  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "signed-out",
    name: "signed out",
    path: "/api/repos/repo-alpha/notes",
    json: { notes: "Look at the parser" },
  },
  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "other-user",
    name: "another user's repo",
    path: "/api/repos/repo-bob/notes",
    json: { notes: "Mine now" },
  },
  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/repos/missing/notes",
    json: { notes: "Look at the parser" },
  },
  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "bad-input",
    name: "notes that are not text",
    path: "/api/repos/repo-alpha/notes",
    json: { notes: 5 },
  },
  {
    handler: "PATCH /api/repos/[id]/notes",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/repos/repo-alpha/notes",
    text: "{",
  },

  {
    handler: "GET /api/repos/[id]/readme",
    kind: "success",
    name: "the readme of the user's own repo",
    path: "/api/repos/repo-alpha/readme",
    upstream: [github("/repos/acme/alpha/readme", README)],
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "success",
    name: "any repo by its GitHub name",
    path: "/api/repos/github%3Aacme%2Fgadget/readme",
    upstream: [github("/repos/acme/gadget/readme", { ...README, html_url: "https://github.com/acme/gadget" })],
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "success",
    name: "a repo without a readme",
    path: "/api/repos/repo-alpha/readme",
    upstream: [hidden("/repos/acme/alpha/readme")],
  },
  { handler: "GET /api/repos/[id]/readme", kind: "signed-out", name: "signed out", path: "/api/repos/repo-alpha/readme" },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "other-user",
    name: "another user's repo, without asking GitHub",
    path: "/api/repos/repo-bob/readme",
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "other-user",
    name: "a repo that GitHub refuses to show the user",
    path: "/api/repos/github%3Aacme%2Fsecret/readme",
    upstream: [refused("/repos/acme/secret/readme")],
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "bad-input",
    name: "a GitHub name without a repo",
    path: "/api/repos/github%3Aacme/readme",
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "bad-input",
    name: "a GitHub name with a third part",
    path: "/api/repos/github%3Aacme%2Fgamma%2Fextra/readme",
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/repos/missing/readme",
  },
  {
    handler: "GET /api/repos/[id]/readme",
    kind: "bad-input",
    name: "a user without a GitHub token",
    path: "/api/repos/repo-alpha/readme",
    sql: [ADA_HAS_NO_TOKEN],
  },

  {
    handler: "GET /api/repos/[id]/contents",
    kind: "success",
    name: "the top folder, folders first and then by name",
    path: "/api/repos/repo-alpha/contents",
    upstream: [
      github("/repos/acme/alpha/contents/", [
        { name: "README.md", path: "README.md", type: "file", size: 31 },
        { name: "src", path: "src", type: "dir", size: 0 },
        { name: "build.rs", path: "build.rs", type: "file", size: 9 },
        { name: "Docs", path: "Docs", type: "dir", size: 0 },
        { name: "vendor", path: "vendor", type: "submodule" },
      ]),
    ],
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "success",
    name: "a folder of a branch, with spaces and a hash in its path",
    path: "/api/repos/repo-alpha/contents?path=my%20docs%2Fpart%20%231&ref=feature%2F1",
    upstream: [
      github("/repos/acme/alpha/contents/my%20docs/part%20%231?ref=feature%2F1", [
        { name: "a.md", path: "my docs/part #1/a.md", type: "file", size: 7 },
      ]),
    ],
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "success",
    name: "a file as GitHub describes it",
    path: "/api/repos/github%3Aacme%2Fgadget/contents?path=README.md",
    upstream: [github("/repos/acme/gadget/contents/README.md", README)],
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "signed-out",
    name: "signed out",
    path: "/api/repos/repo-alpha/contents",
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "other-user",
    name: "another user's repo, without asking GitHub",
    path: "/api/repos/repo-bob/contents",
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    path: "/api/repos/github%3Aacme%2Fsecret/contents",
    upstream: [hidden("/repos/acme/secret/contents/")],
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "bad-input",
    name: "a path that would leave the repo",
    path: "/api/repos/repo-alpha/contents?path=src%2F..%2F..%2Fsecrets",
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "bad-input",
    name: "a GitHub name without an owner",
    path: "/api/repos/github%3A%2Fgamma/contents",
  },
  {
    handler: "GET /api/repos/[id]/contents",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/repos/missing/contents",
  },

  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "success",
    name: "what GitHub says about the user's own repo",
    path: "/api/repos/repo-alpha/github-info",
    upstream: [github("/repos/acme/alpha", GITHUB_REPO)],
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "success",
    name: "a fork with its licence, topics and the user's permissions, by its GitHub name",
    path: "/api/repos/github%3Aada%2Fgadget/github-info",
    upstream: [github("/repos/ada/gadget", GITHUB_FORK)],
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "signed-out",
    name: "signed out",
    path: "/api/repos/repo-alpha/github-info",
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "other-user",
    name: "another user's repo, without asking GitHub",
    path: "/api/repos/repo-bob/github-info",
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    path: "/api/repos/github%3Aacme%2Fsecret/github-info",
    upstream: [hidden("/repos/acme/secret")],
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "bad-input",
    name: "a GitHub name without a repo",
    path: "/api/repos/github%3Aacme/github-info",
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/repos/missing/github-info",
  },
  {
    handler: "GET /api/repos/[id]/github-info",
    kind: "bad-input",
    name: "a user without a GitHub token",
    path: "/api/repos/repo-alpha/github-info",
    sql: [ADA_HAS_NO_TOKEN],
  },

  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "success",
    name: "the image found earlier, without asking GitHub",
    path: "/api/repos/repo-alpha/thumbnail",
    sql: ["UPDATE Repo SET thumbnailUrl = 'https://raw.githubusercontent.com/acme/alpha/HEAD/docs/logo.png' WHERE id = 'repo-alpha'"],
  },
  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "success",
    name: "a repo known to have no image, without asking GitHub",
    path: "/api/repos/repo-alpha/thumbnail",
    sql: ["UPDATE Repo SET thumbnailUrl = 'none' WHERE id = 'repo-alpha'"],
  },
  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "signed-out",
    name: "signed out",
    path: "/api/repos/repo-alpha/thumbnail",
  },
  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "other-user",
    name: "another user's repo, without asking GitHub",
    path: "/api/repos/repo-bob/thumbnail",
  },
  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/repos/missing/thumbnail",
  },
  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "bad-input",
    name: "a user without a GitHub token",
    path: "/api/repos/repo-alpha/thumbnail",
    sql: [ADA_HAS_NO_TOKEN],
  },
  {
    handler: "GET /api/repos/[id]/thumbnail",
    kind: "bad-input",
    name: "GitHub fails",
    path: "/api/repos/repo-alpha/thumbnail",
    upstream: [
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/alpha/readme",
        reply: { status: 500, json: { message: "Server Error" } },
      },
    ],
  },

  {
    handler: "GET /api/github/star",
    kind: "success",
    name: "a repo the user starred",
    path: "/api/github/star?fullName=acme%2Fgadget",
    upstream: [done("/user/starred/acme/gadget", "GET")],
  },
  {
    handler: "GET /api/github/star",
    kind: "success",
    name: "a repo the user did not star",
    path: "/api/github/star?fullName=acme%2Fother",
    upstream: [hidden("/user/starred/acme/other")],
  },
  { handler: "GET /api/github/star", kind: "signed-out", name: "signed out", path: "/api/github/star?fullName=acme%2Fgadget" },
  {
    handler: "GET /api/github/star",
    kind: "other-user",
    name: "ignores a parameter naming another user",
    path: "/api/github/star?fullName=acme%2Fgadget&user=bob",
    upstream: [hidden("/user/starred/acme/gadget")],
  },
  { handler: "GET /api/github/star", kind: "bad-input", name: "no fullName", path: "/api/github/star" },

  {
    handler: "PUT /api/github/star",
    kind: "success",
    name: "stars the repo",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [done("/user/starred/acme/gadget", "PUT")],
  },
  {
    handler: "PUT /api/github/star",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
  },
  {
    handler: "PUT /api/github/star",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    path: "/api/github/star",
    json: { fullName: "acme/secret" },
    upstream: [hidden("/user/starred/acme/secret", "PUT")],
  },
  {
    handler: "PUT /api/github/star",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [rateLimited("/user/starred/acme/gadget", "PUT")],
  },
  {
    handler: "PUT /api/github/star",
    kind: "bad-input",
    name: "a fullName that is not text",
    path: "/api/github/star",
    json: { fullName: 7 },
  },
  { handler: "PUT /api/github/star", kind: "bad-input", name: "malformed JSON", path: "/api/github/star", text: "{" },

  {
    handler: "DELETE /api/github/star",
    kind: "success",
    name: "unstars the repo",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [done("/user/starred/acme/gadget", "DELETE")],
  },
  {
    handler: "DELETE /api/github/star",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
  },
  {
    handler: "DELETE /api/github/star",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    path: "/api/github/star",
    json: { fullName: "acme/secret" },
    upstream: [hidden("/user/starred/acme/secret", "DELETE")],
  },
  {
    handler: "DELETE /api/github/star",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [rateLimited("/user/starred/acme/gadget", "DELETE")],
  },
  { handler: "DELETE /api/github/star", kind: "bad-input", name: "no fullName", path: "/api/github/star", json: {} },
  { handler: "DELETE /api/github/star", kind: "bad-input", name: "malformed JSON", path: "/api/github/star", text: "{" },

  {
    handler: "POST /api/github/fork",
    kind: "success",
    name: "forks the repo",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [
      {
        method: "POST",
        url: "https://api.github.com/repos/acme/gadget/forks",
        reply: { status: 202, json: GITHUB_FORK },
      },
    ],
  },
  {
    handler: "POST /api/github/fork",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
  },
  {
    handler: "POST /api/github/fork",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    path: "/api/github/fork",
    json: { fullName: "acme/secret" },
    upstream: [hidden("/repos/acme/secret/forks", "POST")],
  },
  {
    handler: "POST /api/github/fork",
    kind: "other-user",
    name: "a fork that GitHub does not allow the user",
    path: "/api/github/fork",
    json: { fullName: "acme/locked" },
    upstream: [refused("/repos/acme/locked/forks", "POST")],
  },
  {
    handler: "POST /api/github/fork",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [rateLimited("/repos/acme/gadget/forks", "POST")],
  },
  { handler: "POST /api/github/fork", kind: "bad-input", name: "no fullName", path: "/api/github/fork", json: {} },
  { handler: "POST /api/github/fork", kind: "bad-input", name: "malformed JSON", path: "/api/github/fork", text: "{" },

  {
    handler: "POST /api/feedback",
    kind: "success",
    name: "records a thumbs up",
    path: "/api/feedback",
    json: { repoFullName: "acme/gadget", feedback: "up" },
  },
  {
    handler: "POST /api/feedback",
    kind: "success",
    name: "changes the user's earlier feedback",
    path: "/api/feedback",
    json: { repoFullName: "acme/gadget", feedback: "down" },
    sql: [feedbackOf("feedback-ada", "user-ada", "acme/gadget", "up")],
  },
  { handler: "POST /api/feedback", kind: "signed-out", name: "signed out", path: "/api/feedback", json: { repoFullName: "acme/gadget", feedback: "up" } },
  {
    handler: "POST /api/feedback",
    kind: "other-user",
    name: "another user's feedback on the same repo stays",
    path: "/api/feedback",
    json: { repoFullName: "acme/gadget", feedback: "up" },
    sql: [feedbackOf("feedback-bob", "user-bob", "acme/gadget", "down")],
  },
  {
    handler: "POST /api/feedback",
    kind: "bad-input",
    name: "feedback that is neither up nor down",
    path: "/api/feedback",
    json: { repoFullName: "acme/gadget", feedback: "sideways" },
  },
  { handler: "POST /api/feedback", kind: "bad-input", name: "no repo", path: "/api/feedback", json: { feedback: "up" } },
  { handler: "POST /api/feedback", kind: "bad-input", name: "malformed JSON", path: "/api/feedback", text: "{" },

  {
    handler: "DELETE /api/feedback",
    kind: "success",
    name: "removes the user's feedback",
    path: "/api/feedback",
    json: { repoFullName: "acme/gadget" },
    sql: [feedbackOf("feedback-ada", "user-ada", "acme/gadget", "up")],
  },
  { handler: "DELETE /api/feedback", kind: "signed-out", name: "signed out", path: "/api/feedback", json: { repoFullName: "acme/gadget" } },
  {
    handler: "DELETE /api/feedback",
    kind: "other-user",
    name: "another user's feedback on the same repo stays",
    path: "/api/feedback",
    json: { repoFullName: "acme/gadget" },
    sql: [feedbackOf("feedback-bob", "user-bob", "acme/gadget", "down")],
  },
  { handler: "DELETE /api/feedback", kind: "bad-input", name: "no repo", path: "/api/feedback", json: {} },
  { handler: "DELETE /api/feedback", kind: "bad-input", name: "malformed JSON", path: "/api/feedback", text: "{" },

  {
    handler: "POST /api/dismissed",
    kind: "success",
    name: "dismisses a recommendation",
    path: "/api/dismissed",
    json: { repoFullName: "acme/gadget" },
  },
  {
    handler: "POST /api/dismissed",
    kind: "success",
    name: "one dismissed already",
    path: "/api/dismissed",
    json: { repoFullName: "acme/gadget" },
    sql: [dismissalOf("dismissed-ada", "user-ada", "acme/gadget")],
  },
  { handler: "POST /api/dismissed", kind: "signed-out", name: "signed out", path: "/api/dismissed", json: { repoFullName: "acme/gadget" } },
  {
    handler: "POST /api/dismissed",
    kind: "other-user",
    name: "one another user dismissed",
    path: "/api/dismissed",
    json: { repoFullName: "acme/gadget" },
    sql: [dismissalOf("dismissed-bob", "user-bob", "acme/gadget")],
  },
  { handler: "POST /api/dismissed", kind: "bad-input", name: "no repo", path: "/api/dismissed", json: {} },
  { handler: "POST /api/dismissed", kind: "bad-input", name: "malformed JSON", path: "/api/dismissed", text: "{" },

  {
    handler: "DELETE /api/dismissed",
    kind: "success",
    name: "restores a recommendation",
    path: "/api/dismissed",
    json: { repoFullName: "acme/gadget" },
    sql: [dismissalOf("dismissed-ada", "user-ada", "acme/gadget")],
  },
  { handler: "DELETE /api/dismissed", kind: "signed-out", name: "signed out", path: "/api/dismissed", json: { repoFullName: "acme/gadget" } },
  {
    handler: "DELETE /api/dismissed",
    kind: "other-user",
    name: "one another user dismissed stays",
    path: "/api/dismissed",
    json: { repoFullName: "acme/gadget" },
    sql: [dismissalOf("dismissed-bob", "user-bob", "acme/gadget")],
  },
  { handler: "DELETE /api/dismissed", kind: "bad-input", name: "no repo", path: "/api/dismissed", json: {} },
  { handler: "DELETE /api/dismissed", kind: "bad-input", name: "malformed JSON", path: "/api/dismissed", text: "{" },

  {
    handler: "POST /api/chat/save-repo",
    kind: "success",
    name: "saves a new repo",
    path: "/api/chat/save-repo",
    json: suggestion(2001, "acme", "gadget"),
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "success",
    name: "saves a new repo into a collection",
    path: "/api/chat/save-repo",
    json: { ...suggestion(2001, "acme", "gadget"), collectionId: "collection-later" },
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "success",
    name: "refreshes the user's own entry without asking GitHub",
    path: "/api/chat/save-repo",
    json: { ...suggestion(1001, "acme", "alpha"), collectionId: "collection-work" },
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "signed-out",
    name: "signed out",
    path: "/api/chat/save-repo",
    json: suggestion(2001, "acme", "gadget"),
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "other-user",
    name: "another user's repo that GitHub shows the user keeps its entry and gives only public details",
    path: "/api/chat/save-repo",
    json: { ...suggestion(1003, "bobs", "gamma"), collectionId: "collection-later" },
    upstream: [github("/repositories/1003", { id: 1003, full_name: "bobs/gamma" })],
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "other-user",
    name: "another user's repo that GitHub hides from the user",
    path: "/api/chat/save-repo",
    json: { ...suggestion(1003, "bobs", "guess"), collectionId: "collection-later" },
    upstream: [hidden("/repositories/1003")],
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "other-user",
    name: "another user's collection is left alone",
    path: "/api/chat/save-repo",
    json: { ...suggestion(2001, "acme", "gadget"), collectionId: "collection-bob" },
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "bad-input",
    name: "no url",
    path: "/api/chat/save-repo",
    json: { ...suggestion(2001, "acme", "gadget"), url: "" },
  },
  {
    handler: "POST /api/chat/save-repo",
    kind: "bad-input",
    name: "a GitHub ID that is not a number",
    path: "/api/chat/save-repo",
    json: { ...suggestion(2001, "acme", "gadget"), githubId: "abc" },
  },
  { handler: "POST /api/chat/save-repo", kind: "bad-input", name: "malformed JSON", path: "/api/chat/save-repo", text: "{" },
];
