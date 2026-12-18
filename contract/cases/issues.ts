import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// Reading, creating and updating a repo's GitHub issues, their comments, labels and
// milestones. These handlers pass on what GitHub answers with the user's token, so
// "another user" is a user whom GitHub doesn't let see the repo. None of them caches
// GitHub's answers. What a GitHub 401 does to a GET is in github.test.ts.

const github = (method: string, path: string, json: Json, status?: number): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { json, ...(status && { status }) },
});

/** What GitHub says about a repo or issue that doesn't exist, or that the user may not see. */
const hidden = (method: string, path: string): Stub => github(method, path, { message: "Not Found" }, 404);

/** GitHub's primary rate limit, with a reset that has passed. */
const rateLimited = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: {
    status: 403,
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000" },
    json: { message: "API rate limit exceeded for user ID 101." },
  },
});

const USER = { login: "ada", id: 101, avatar_url: "https://avatars.githubusercontent.com/u/101" };
const LABEL = { id: 1, name: "bug", color: "d73a4a", description: "Something isn't working" };
const MILESTONE = { id: 5, number: 2, title: "v1.0", state: "open", open_issues: 3, closed_issues: 1, due_on: null };

const issue = (number: number, title: string, extra: { [key: string]: Json } = {}) => ({
  id: 1000 + number,
  number,
  title,
  state: "open",
  state_reason: null,
  body: "It breaks.",
  user: USER,
  labels: [LABEL],
  assignees: [],
  milestone: null,
  comments: 1,
  html_url: `https://github.com/acme/gadget/issues/${number}`,
  created_at: "2026-01-02T09:00:00Z",
  updated_at: "2026-01-03T09:00:00Z",
  closed_at: null,
  ...extra,
});

/** GitHub lists pull requests among a repo's issues. */
const pullRequest = (number: number) =>
  issue(number, "Add a parser", { pull_request: { url: `https://api.github.com/repos/acme/gadget/pulls/${number}` } });

const COMMENT = {
  id: 77,
  body: "Same here.",
  user: { login: "bob", id: 102, avatar_url: "https://avatars.githubusercontent.com/u/102" },
  html_url: "https://github.com/acme/gadget/issues/12#issuecomment-77",
  created_at: "2026-01-03T09:00:00Z",
  updated_at: "2026-01-03T09:00:00Z",
};

/** The query Octokit sends for a list with the handler's defaults. */
const LIST = "state=open&page=1&per_page=25&sort=updated&direction=desc";
const GADGET = "owner=acme&repo=gadget";

export const issueCases: ContractCase[] = [
  {
    handler: "GET /api/github/issues",
    kind: "success",
    name: "a full page from GitHub without its pull requests",
    path: "/api/github/issues?owner=acme&repo=gadget&per_page=3",
    upstream: [
      github("GET", "/repos/acme/gadget/issues?state=open&page=1&per_page=3&sort=updated&direction=desc", [
        issue(14, "Crash on start"),
        pullRequest(13),
        issue(12, "Wrong colour"),
      ]),
    ],
  },
  {
    handler: "GET /api/github/issues",
    kind: "success",
    name: "the last page, with the defaults",
    path: `/api/github/issues?${GADGET}`,
    upstream: [github("GET", `/repos/acme/gadget/issues?${LIST}`, [issue(12, "Wrong colour")])],
  },
  {
    handler: "GET /api/github/issues",
    kind: "success",
    name: "closed issues with a label, oldest first, on the second page",
    path: `/api/github/issues?${GADGET}&state=closed&labels=bug&sort=created&direction=asc&page=2&per_page=10`,
    upstream: [
      github(
        "GET",
        "/repos/acme/gadget/issues?state=closed&labels=bug&sort=created&direction=asc&page=2&per_page=10",
        [issue(3, "Old crash", { state: "closed", state_reason: "completed", closed_at: "2026-01-04T09:00:00Z" })],
      ),
    ],
  },
  { handler: "GET /api/github/issues", kind: "signed-out", name: "signed out", path: `/api/github/issues?${GADGET}` },
  {
    handler: "GET /api/github/issues",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/issues?${GADGET}`,
    upstream: [hidden("GET", `/repos/acme/gadget/issues?${LIST}`)],
  },
  { handler: "GET /api/github/issues", kind: "bad-input", name: "no repo", path: "/api/github/issues?owner=acme" },
  {
    handler: "GET /api/github/issues",
    kind: "bad-input",
    name: "a page that is not a number",
    path: `/api/github/issues?${GADGET}&page=two`,
    upstream: [
      github("GET", "/repos/acme/gadget/issues?state=open&page=NaN&per_page=25&sort=updated&direction=desc", [
        issue(12, "Wrong colour"),
      ]),
    ],
  },
  {
    handler: "GET /api/github/issues",
    kind: "bad-input",
    name: "a state that GitHub doesn't know",
    path: `/api/github/issues?${GADGET}&state=stale`,
    upstream: [
      github(
        "GET",
        "/repos/acme/gadget/issues?state=stale&page=1&per_page=25&sort=updated&direction=desc",
        { message: "Validation Failed" },
        422,
      ),
    ],
  },
  {
    handler: "GET /api/github/issues",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/issues?owner=acme&repo=rate-limited",
    upstream: [rateLimited(`/repos/acme/rate-limited/issues?${LIST}`)],
  },

  {
    handler: "GET /api/github/issues/[number]",
    kind: "success",
    name: "an issue",
    path: `/api/github/issues/12?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget/issues/12", issue(12, "Wrong colour", { milestone: MILESTONE }))],
  },
  {
    handler: "GET /api/github/issues/[number]",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/issues/12?${GADGET}`,
  },
  {
    handler: "GET /api/github/issues/[number]",
    kind: "other-user",
    name: "an issue that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/issues/12?${GADGET}`,
    upstream: [hidden("GET", "/repos/acme/gadget/issues/12")],
  },
  {
    handler: "GET /api/github/issues/[number]",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/issues/12?repo=gadget",
  },
  {
    handler: "GET /api/github/issues/[number]",
    kind: "bad-input",
    name: "a number that is not a number",
    path: `/api/github/issues/twelve?${GADGET}`,
    upstream: [hidden("GET", "/repos/acme/gadget/issues/NaN")],
  },

  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "success",
    name: "closing an issue as not planned",
    path: `/api/github/issues/12?${GADGET}`,
    json: { state: "closed", state_reason: "not_planned" },
    upstream: [
      {
        ...github(
          "PATCH",
          "/repos/acme/gadget/issues/12",
          issue(12, "Wrong colour", { state: "closed", state_reason: "not_planned", closed_at: "2026-01-05T09:00:00Z" }),
        ),
        bodyIncludes: '"state_reason":"not_planned"',
      },
    ],
  },
  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "success",
    name: "taking an issue out of its milestone",
    path: `/api/github/issues/12?${GADGET}`,
    json: { title: "Wrong colour on dark themes", labels: ["bug", "ui"], milestone: null },
    upstream: [
      {
        ...github("PATCH", "/repos/acme/gadget/issues/12", issue(12, "Wrong colour on dark themes")),
        bodyIncludes: '"milestone":null',
      },
    ],
  },
  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/issues/12?${GADGET}`,
    json: { state: "closed" },
  },
  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "other-user",
    name: "an issue that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/issues/12?${GADGET}`,
    json: { state: "closed" },
    upstream: [hidden("PATCH", "/repos/acme/gadget/issues/12")],
  },
  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/issues/12?owner=acme",
    json: { state: "closed" },
  },
  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "bad-input",
    name: "malformed JSON",
    path: `/api/github/issues/12?${GADGET}`,
    text: "{",
  },
  {
    handler: "PATCH /api/github/issues/[number]",
    kind: "bad-input",
    name: "a token that GitHub refuses",
    path: `/api/github/issues/12?${GADGET}`,
    json: { state: "closed" },
    upstream: [github("PATCH", "/repos/acme/gadget/issues/12", { message: "Bad credentials" }, 401)],
  },

  {
    handler: "GET /api/github/issues/[number]/comments",
    kind: "success",
    name: "the first 50 comments",
    path: `/api/github/issues/12/comments?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget/issues/12/comments?per_page=50", [COMMENT])],
  },
  {
    handler: "GET /api/github/issues/[number]/comments",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/issues/12/comments?${GADGET}`,
  },
  {
    handler: "GET /api/github/issues/[number]/comments",
    kind: "other-user",
    name: "an issue that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/issues/12/comments?${GADGET}`,
    upstream: [hidden("GET", "/repos/acme/gadget/issues/12/comments?per_page=50")],
  },
  {
    handler: "GET /api/github/issues/[number]/comments",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/issues/12/comments?repo=gadget",
  },

  {
    handler: "POST /api/github/issues/[number]/comments",
    kind: "success",
    name: "a comment",
    path: `/api/github/issues/12/comments?${GADGET}`,
    json: { body: "Same here." },
    upstream: [
      { ...github("POST", "/repos/acme/gadget/issues/12/comments", COMMENT, 201), bodyIncludes: '"body":"Same here."' },
    ],
  },
  {
    handler: "POST /api/github/issues/[number]/comments",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/issues/12/comments?${GADGET}`,
    json: { body: "Same here." },
  },
  {
    handler: "POST /api/github/issues/[number]/comments",
    kind: "other-user",
    name: "an issue that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/issues/12/comments?${GADGET}`,
    json: { body: "Same here." },
    upstream: [hidden("POST", "/repos/acme/gadget/issues/12/comments")],
  },
  {
    handler: "POST /api/github/issues/[number]/comments",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/issues/12/comments?owner=acme",
    json: { body: "Same here." },
  },
  {
    handler: "POST /api/github/issues/[number]/comments",
    kind: "bad-input",
    name: "malformed JSON",
    path: `/api/github/issues/12/comments?${GADGET}`,
    text: "{",
  },
  {
    handler: "POST /api/github/issues/[number]/comments",
    kind: "bad-input",
    name: "an empty comment",
    path: `/api/github/issues/12/comments?${GADGET}`,
    json: { body: "" },
    upstream: [
      github(
        "POST",
        "/repos/acme/gadget/issues/12/comments",
        { message: "Validation Failed", errors: [{ resource: "IssueComment", code: "missing_field", field: "body" }] },
        422,
      ),
    ],
  },

  {
    handler: "POST /api/github/issues/create",
    kind: "success",
    name: "an issue with labels, an assignee and a milestone",
    path: `/api/github/issues/create?${GADGET}`,
    json: { title: "Crash on start", body: "It breaks.", labels: ["bug"], assignees: ["ada"], milestone: 2 },
    upstream: [
      {
        ...github("POST", "/repos/acme/gadget/issues", issue(15, "Crash on start", { assignees: [USER], milestone: MILESTONE }), 201),
        bodyIncludes: '"milestone":2',
      },
    ],
  },
  {
    handler: "POST /api/github/issues/create",
    kind: "success",
    name: "an issue with only a title",
    path: `/api/github/issues/create?${GADGET}`,
    json: { title: "Crash on start" },
    upstream: [
      {
        ...github("POST", "/repos/acme/gadget/issues", issue(15, "Crash on start", { body: null, labels: [] }), 201),
        bodyIncludes: '"title":"Crash on start"',
      },
    ],
  },
  {
    handler: "POST /api/github/issues/create",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/issues/create?${GADGET}`,
    json: { title: "Crash on start" },
  },
  {
    handler: "POST /api/github/issues/create",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/issues/create?${GADGET}`,
    json: { title: "Crash on start" },
    upstream: [hidden("POST", "/repos/acme/gadget/issues")],
  },
  {
    handler: "POST /api/github/issues/create",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/issues/create?repo=gadget",
    json: { title: "Crash on start" },
  },
  {
    handler: "POST /api/github/issues/create",
    kind: "bad-input",
    name: "malformed JSON",
    path: `/api/github/issues/create?${GADGET}`,
    text: "{",
  },
  {
    handler: "POST /api/github/issues/create",
    kind: "bad-input",
    name: "a token that GitHub refuses",
    path: `/api/github/issues/create?${GADGET}`,
    json: { title: "Crash on start" },
    upstream: [github("POST", "/repos/acme/gadget/issues", { message: "Bad credentials" }, 401)],
  },

  {
    handler: "GET /api/github/labels",
    kind: "success",
    name: "the first 100 labels",
    path: `/api/github/labels?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget/labels?per_page=100", [LABEL, { ...LABEL, id: 2, name: "ui", color: "0e8a16", description: null }])],
  },
  { handler: "GET /api/github/labels", kind: "signed-out", name: "signed out", path: `/api/github/labels?${GADGET}` },
  {
    handler: "GET /api/github/labels",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/labels?${GADGET}`,
    upstream: [hidden("GET", "/repos/acme/gadget/labels?per_page=100")],
  },
  { handler: "GET /api/github/labels", kind: "bad-input", name: "no repo", path: "/api/github/labels?owner=acme" },

  {
    handler: "GET /api/github/milestones",
    kind: "success",
    name: "the first 100 open milestones",
    path: `/api/github/milestones?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget/milestones?state=open&per_page=100", [MILESTONE])],
  },
  {
    handler: "GET /api/github/milestones",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/milestones?${GADGET}`,
  },
  {
    handler: "GET /api/github/milestones",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/milestones?${GADGET}`,
    upstream: [hidden("GET", "/repos/acme/gadget/milestones?state=open&per_page=100")],
  },
  {
    handler: "GET /api/github/milestones",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/milestones?repo=gadget",
  },
];
