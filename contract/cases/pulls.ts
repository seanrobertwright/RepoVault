import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// Reviewing, commenting on and merging a repo's pull requests on GitHub. These handlers
// pass on what GitHub answers with the user's token, so "another user" is a user whom
// GitHub doesn't let see the repo. A stub's bodyIncludes checks what the handler sends
// GitHub.

const DOCS = "https://docs.github.com/rest/pulls/pulls";

const github = (path: string, json: Json, headers?: Record<string, string>): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { json, ...(headers && { headers }) },
});

/** A change sent to GitHub, which answers with `json`. */
const send = (method: string, path: string, bodyIncludes: string, json: Json, status = 200): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  bodyIncludes,
  reply: { status, json },
});

/** What GitHub says about something that doesn't exist, or that the user may not see. */
const hidden = (path: string, method = "GET"): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { status: 404, json: { message: "Not Found", documentation_url: DOCS } },
});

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

const ADA = { login: "ada", id: 101, avatar_url: "https://avatars.githubusercontent.com/u/101", type: "User" };
const BOB = { login: "bob", id: 102, avatar_url: "https://avatars.githubusercontent.com/u/102", type: "User" };

const PULL = {
  id: 9000000001,
  number: 12,
  title: "Fix the parser",
  body: "It stopped at the first quote.",
  state: "open",
  locked: false,
  draft: false,
  merged: false,
  mergeable: true,
  mergeable_state: "clean",
  head: { label: "ada:fix/parser", ref: "fix/parser", sha: "c0ffee" },
  base: { label: "acme:trunk", ref: "trunk", sha: "beef" },
  user: ADA,
  labels: [{ id: 1, name: "bug", color: "d73a4a" }],
  assignees: [ADA],
  requested_reviewers: [BOB],
  created_at: "2026-01-02T09:00:00Z",
  updated_at: "2026-01-03T09:00:00Z",
  closed_at: null,
  merged_at: null,
  additions: 3,
  deletions: 1,
  changed_files: 2,
  comments: 1,
  html_url: "https://github.com/acme/gadget/pull/12",
};

const MERGED = {
  ...PULL,
  id: 9000000002,
  number: 11,
  title: "Add a logo",
  state: "closed",
  merged: true,
  mergeable: null,
  mergeable_state: "unknown",
  closed_at: "2026-01-01T10:00:00Z",
  merged_at: "2026-01-01T10:00:00Z",
  html_url: "https://github.com/acme/gadget/pull/11",
};

const CLOSED = {
  ...PULL,
  id: 9000000003,
  number: 10,
  title: "Try another parser",
  state: "closed",
  draft: true,
  closed_at: "2025-12-31T10:00:00Z",
  html_url: "https://github.com/acme/gadget/pull/10",
};

// Review comment IDs are past what 32 bits hold, as GitHub's are today.
const COMMENT = {
  id: 2200000001,
  pull_request_review_id: 3300000001,
  commit_id: "c0ffee",
  path: "src/parse.rs",
  line: 3,
  side: "RIGHT",
  diff_hunk: "@@ -1,3 +1,3 @@\n fn parse() {\n-    stop();\n+    go();",
  body: "Why not keep going?",
  user: BOB,
  created_at: "2026-01-02T10:00:00Z",
  updated_at: "2026-01-02T10:05:00Z",
  html_url: "https://github.com/acme/gadget/pull/12#discussion_r2200000001",
};

const REPLY = {
  ...COMMENT,
  id: 2200000002,
  in_reply_to_id: 2200000001,
  // An outdated comment has no line.
  line: null,
  body: "Because the next quote ends it.",
  user: ADA,
  created_at: "2026-01-02T11:00:00Z",
  updated_at: "2026-01-02T11:00:00Z",
};

const GADGET = "owner=acme&repo=gadget";
const PULLS = "/repos/acme/gadget/pulls";

export const pullCases: ContractCase[] = [
  // The list is cached for five minutes, for the user who asked, and the server keeps it
  // between cases. So each case asks about its own repo.
  {
    handler: "GET /api/github/pulls",
    kind: "success",
    name: "open, merged and closed ones, with more after them",
    path: "/api/github/pulls?owner=acme&repo=pulls-listed&state=all&page=2&per_page=3",
    upstream: [
      github(
        "/repos/acme/pulls-listed/pulls?state=all&per_page=3&page=2&sort=updated&direction=desc",
        [PULL, MERGED, CLOSED],
        {
          "x-ratelimit-remaining": "4999",
          "x-ratelimit-reset": "1700000000",
          link: '<https://api.github.com/repos/acme/pulls-listed/pulls?state=all&per_page=3&page=3>; rel="next"',
        },
      ),
    ],
  },
  {
    handler: "GET /api/github/pulls",
    kind: "success",
    name: "the first page of every state by default",
    path: "/api/github/pulls?owner=acme&repo=pulls-default",
    upstream: [
      github("/repos/acme/pulls-default/pulls?state=all&per_page=25&page=1&sort=updated&direction=desc", []),
    ],
  },
  {
    handler: "GET /api/github/pulls",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/pulls?owner=acme&repo=pulls-signed-out&state=open",
  },
  {
    handler: "GET /api/github/pulls",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/pulls?owner=acme&repo=pulls-hidden&state=open",
    upstream: [hidden("/repos/acme/pulls-hidden/pulls?state=open&per_page=25&page=1&sort=updated&direction=desc")],
  },
  { handler: "GET /api/github/pulls", kind: "bad-input", name: "no repo", path: "/api/github/pulls?owner=acme" },
  {
    handler: "GET /api/github/pulls",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/pulls?owner=acme&repo=pulls-rate-limited&state=open",
    upstream: [rateLimited("/repos/acme/pulls-rate-limited/pulls?state=open&per_page=25&page=1&sort=updated&direction=desc")],
  },
  {
    handler: "GET /api/github/pulls",
    kind: "bad-input",
    name: "a page that is not a number",
    path: "/api/github/pulls?owner=acme&repo=pulls-bad-page&state=open&page=two",
    upstream: [
      github("/repos/acme/pulls-bad-page/pulls?state=open&per_page=25&page=two&sort=updated&direction=desc", [PULL]),
    ],
  },
  {
    handler: "GET /api/github/pulls",
    kind: "bad-input",
    name: "a state that pull requests don't have",
    path: "/api/github/pulls?owner=acme&repo=pulls-bad-state&state=merged",
    upstream: [
      {
        method: "GET",
        url: "https://api.github.com/repos/acme/pulls-bad-state/pulls?state=merged&per_page=25&page=1&sort=updated&direction=desc",
        reply: { status: 422, json: { message: "Validation Failed", errors: [{ field: "state", code: "invalid" }] } },
      },
    ],
  },

  {
    handler: "GET /api/github/pulls/[number]",
    kind: "success",
    name: "an open pull request",
    path: `/api/github/pulls/12?${GADGET}`,
    upstream: [github(`${PULLS}/12`, PULL)],
  },
  {
    handler: "GET /api/github/pulls/[number]",
    kind: "success",
    name: "a merged pull request by a deleted account",
    path: `/api/github/pulls/11?${GADGET}`,
    upstream: [github(`${PULLS}/11`, { ...MERGED, user: null, body: null })],
  },
  { handler: "GET /api/github/pulls/[number]", kind: "signed-out", name: "signed out", path: `/api/github/pulls/12?${GADGET}` },
  {
    handler: "GET /api/github/pulls/[number]",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12?${GADGET}`,
    upstream: [hidden(`${PULLS}/12`)],
  },
  { handler: "GET /api/github/pulls/[number]", kind: "bad-input", name: "no owner", path: "/api/github/pulls/12?repo=gadget" },
  {
    handler: "GET /api/github/pulls/[number]",
    kind: "bad-input",
    name: "a number that is not a number",
    path: `/api/github/pulls/twelve?${GADGET}`,
    upstream: [hidden(`${PULLS}/NaN`)],
  },

  {
    handler: "GET /api/github/pulls/[number]/files",
    kind: "success",
    name: "a changed file and a renamed one without a patch",
    path: `/api/github/pulls/12/files?${GADGET}`,
    upstream: [
      github(`${PULLS}/12/files?per_page=100`, [
        {
          sha: "file-sha",
          filename: "src/parse.rs",
          status: "modified",
          additions: 3,
          deletions: 1,
          changes: 4,
          blob_url: "https://github.com/acme/gadget/blob/c0ffee/src/parse.rs",
          patch: "@@ -1,3 +1,3 @@\n fn parse() {\n-    stop();\n+    go();",
        },
        {
          sha: "logo-sha",
          filename: "logo.png",
          status: "renamed",
          additions: 0,
          deletions: 0,
          changes: 0,
          blob_url: "https://github.com/acme/gadget/blob/c0ffee/logo.png",
          previous_filename: "old-logo.png",
        },
      ]),
    ],
  },
  {
    handler: "GET /api/github/pulls/[number]/files",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/files?${GADGET}`,
  },
  {
    handler: "GET /api/github/pulls/[number]/files",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/files?${GADGET}`,
    upstream: [hidden(`${PULLS}/12/files?per_page=100`)],
  },
  {
    handler: "GET /api/github/pulls/[number]/files",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/pulls/12/files?owner=acme",
  },

  {
    handler: "GET /api/github/pulls/[number]/comments",
    kind: "success",
    name: "a comment on a line and a reply to it",
    path: `/api/github/pulls/12/comments?${GADGET}`,
    upstream: [github(`${PULLS}/12/comments?per_page=100`, [COMMENT, { ...REPLY, user: null }])],
  },
  {
    handler: "GET /api/github/pulls/[number]/comments",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/comments?${GADGET}`,
  },
  {
    handler: "GET /api/github/pulls/[number]/comments",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/comments?${GADGET}`,
    upstream: [hidden(`${PULLS}/12/comments?per_page=100`)],
  },
  {
    handler: "GET /api/github/pulls/[number]/comments",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/pulls/12/comments?owner=acme",
  },

  {
    handler: "GET /api/github/pulls/[number]/reviews",
    kind: "success",
    name: "an approval and a review not yet submitted",
    path: `/api/github/pulls/12/reviews?${GADGET}`,
    upstream: [
      github(`${PULLS}/12/reviews`, [
        {
          id: 3300000001,
          user: BOB,
          body: "Looks good.",
          state: "APPROVED",
          html_url: "https://github.com/acme/gadget/pull/12#pullrequestreview-3300000001",
          submitted_at: "2026-01-03T08:00:00Z",
          commit_id: "c0ffee",
        },
        {
          id: 3300000002,
          user: null,
          body: "",
          state: "PENDING",
          html_url: "https://github.com/acme/gadget/pull/12#pullrequestreview-3300000002",
          commit_id: "c0ffee",
        },
      ]),
    ],
  },
  {
    handler: "GET /api/github/pulls/[number]/reviews",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/reviews?${GADGET}`,
  },
  {
    handler: "GET /api/github/pulls/[number]/reviews",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/reviews?${GADGET}`,
    upstream: [hidden(`${PULLS}/12/reviews`)],
  },
  {
    handler: "GET /api/github/pulls/[number]/reviews",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/pulls/12/reviews?owner=acme",
  },

  {
    handler: "POST /api/github/pulls/create",
    kind: "success",
    name: "a draft",
    path: "/api/github/pulls/create",
    json: { owner: "acme", repo: "gadget", title: "Fix the parser", body: "Closes #3", head: "fix/parser", base: "trunk", draft: true },
    upstream: [send("POST", PULLS, '"draft":true', { ...PULL, draft: true, body: "Closes #3" }, 201)],
  },
  {
    handler: "POST /api/github/pulls/create",
    kind: "success",
    name: "without a description",
    path: "/api/github/pulls/create",
    json: { owner: "acme", repo: "gadget", title: "Fix the parser", head: "fix/parser", base: "trunk" },
    upstream: [send("POST", PULLS, '"body":""', { ...PULL, body: null }, 201)],
  },
  {
    handler: "POST /api/github/pulls/create",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/pulls/create",
    json: { owner: "acme", repo: "gadget", title: "Fix the parser", head: "fix/parser", base: "trunk" },
  },
  {
    handler: "POST /api/github/pulls/create",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/pulls/create",
    json: { owner: "acme", repo: "gadget", title: "Fix the parser", head: "fix/parser", base: "trunk" },
    upstream: [hidden(PULLS, "POST")],
  },
  {
    handler: "POST /api/github/pulls/create",
    kind: "bad-input",
    name: "no title",
    path: "/api/github/pulls/create",
    json: { owner: "acme", repo: "gadget", title: "", head: "fix/parser", base: "trunk" },
  },
  {
    handler: "POST /api/github/pulls/create",
    kind: "bad-input",
    name: "a branch with nothing to merge",
    path: "/api/github/pulls/create",
    json: { owner: "acme", repo: "gadget", title: "Fix the parser", head: "trunk", base: "trunk" },
    upstream: [
      send(
        "POST",
        PULLS,
        '"head":"trunk"',
        { message: "Validation Failed", errors: [{ resource: "PullRequest", code: "custom", message: "No commits between trunk and trunk" }], documentation_url: DOCS },
        422,
      ),
    ],
  },
  { handler: "POST /api/github/pulls/create", kind: "bad-input", name: "malformed JSON", path: "/api/github/pulls/create", text: "{" },

  {
    handler: "POST /api/github/pulls/[number]/reviews/comments",
    kind: "success",
    name: "a comment on a line",
    path: `/api/github/pulls/12/reviews/comments?${GADGET}`,
    json: { body: "Why not keep going?", path: "src/parse.rs", line: 3, commit_id: "c0ffee" },
    upstream: [send("POST", `${PULLS}/12/comments`, '"side":"RIGHT"', COMMENT, 201)],
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/comments",
    kind: "success",
    name: "a comment on a removed line",
    path: `/api/github/pulls/12/reviews/comments?${GADGET}`,
    json: { body: "Why not keep going?", path: "src/parse.rs", line: 2, side: "LEFT", commit_id: "c0ffee" },
    upstream: [send("POST", `${PULLS}/12/comments`, '"side":"LEFT"', { ...COMMENT, line: 2, side: "LEFT" }, 201)],
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/comments",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/reviews/comments?${GADGET}`,
    json: { body: "Why not keep going?", path: "src/parse.rs", line: 3, commit_id: "c0ffee" },
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/comments",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/reviews/comments?${GADGET}`,
    json: { body: "Why not keep going?", path: "src/parse.rs", line: 3, commit_id: "c0ffee" },
    upstream: [hidden(`${PULLS}/12/comments`, "POST")],
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/comments",
    kind: "bad-input",
    name: "no commit",
    path: `/api/github/pulls/12/reviews/comments?${GADGET}`,
    json: { body: "Why not keep going?", path: "src/parse.rs", line: 3 },
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/comments",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/pulls/12/reviews/comments?owner=acme",
    json: { body: "Why not keep going?", path: "src/parse.rs", line: 3, commit_id: "c0ffee" },
  },

  {
    handler: "POST /api/github/pulls/[number]/comments/reply",
    kind: "success",
    name: "a reply to a comment",
    path: `/api/github/pulls/12/comments/reply?${GADGET}`,
    json: { body: "Because the next quote ends it.", in_reply_to: 2200000001 },
    upstream: [
      send("POST", `${PULLS}/12/comments/2200000001/replies`, '"body":"Because the next quote ends it."', REPLY, 201),
    ],
  },
  {
    handler: "POST /api/github/pulls/[number]/comments/reply",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/comments/reply?${GADGET}`,
    json: { body: "Because the next quote ends it.", in_reply_to: 2200000001 },
  },
  {
    handler: "POST /api/github/pulls/[number]/comments/reply",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/comments/reply?${GADGET}`,
    json: { body: "Because the next quote ends it.", in_reply_to: 2200000001 },
    upstream: [hidden(`${PULLS}/12/comments/2200000001/replies`, "POST")],
  },
  {
    handler: "POST /api/github/pulls/[number]/comments/reply",
    kind: "bad-input",
    name: "no comment to reply to",
    path: `/api/github/pulls/12/comments/reply?${GADGET}`,
    json: { body: "Because the next quote ends it." },
  },

  {
    handler: "POST /api/github/pulls/[number]/reviews/submit",
    kind: "success",
    name: "an approval with a comment on a line",
    path: `/api/github/pulls/12/reviews/submit?${GADGET}`,
    json: {
      event: "APPROVE",
      body: "Looks good.",
      comments: [{ path: "src/parse.rs", line: 3, body: "Nice.", side: "RIGHT" }],
    },
    upstream: [
      send(
        "POST",
        `${PULLS}/12/reviews`,
        '"comments":[{"path":"src/parse.rs","line":3,"body":"Nice.","side":"RIGHT"}]',
        {
          id: 3300000003,
          user: ADA,
          body: "Looks good.",
          state: "APPROVED",
          html_url: "https://github.com/acme/gadget/pull/12#pullrequestreview-3300000003",
          submitted_at: "2026-01-03T09:00:00Z",
          commit_id: "c0ffee",
        },
      ),
    ],
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/submit",
    kind: "success",
    name: "a request for changes without a body",
    path: `/api/github/pulls/12/reviews/submit?${GADGET}`,
    json: { event: "REQUEST_CHANGES" },
    upstream: [
      send("POST", `${PULLS}/12/reviews`, '"event":"REQUEST_CHANGES"', {
        id: 3300000004,
        user: ADA,
        body: "",
        state: "CHANGES_REQUESTED",
        submitted_at: "2026-01-03T09:00:00Z",
      }),
    ],
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/submit",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/reviews/submit?${GADGET}`,
    json: { event: "APPROVE" },
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/submit",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/reviews/submit?${GADGET}`,
    json: { event: "APPROVE" },
    upstream: [hidden(`${PULLS}/12/reviews`, "POST")],
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/submit",
    kind: "bad-input",
    name: "an event that is not a review",
    path: `/api/github/pulls/12/reviews/submit?${GADGET}`,
    json: { event: "DISMISS" },
  },
  {
    handler: "POST /api/github/pulls/[number]/reviews/submit",
    kind: "bad-input",
    name: "an approval of the user's own pull request",
    path: `/api/github/pulls/12/reviews/submit?${GADGET}`,
    json: { event: "APPROVE" },
    upstream: [
      send(
        "POST",
        `${PULLS}/12/reviews`,
        '"event":"APPROVE"',
        { message: "Unprocessable Entity", errors: ["Can not approve your own pull request"], documentation_url: DOCS },
        422,
      ),
    ],
  },

  {
    handler: "PUT /api/github/pulls/[number]/merge",
    kind: "success",
    name: "a squash of the commit the page shows",
    path: `/api/github/pulls/12/merge?${GADGET}`,
    json: { merge_method: "squash", sha: "c0ffee" },
    upstream: [
      send("PUT", `${PULLS}/12/merge`, '"merge_method":"squash"', {
        sha: "d00d",
        merged: true,
        message: "Pull Request successfully merged",
      }),
    ],
  },
  {
    handler: "PUT /api/github/pulls/[number]/merge",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/merge?${GADGET}`,
    json: { merge_method: "merge", sha: "c0ffee" },
  },
  {
    handler: "PUT /api/github/pulls/[number]/merge",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/merge?${GADGET}`,
    json: { merge_method: "merge", sha: "c0ffee" },
    upstream: [hidden(`${PULLS}/12/merge`, "PUT")],
  },
  {
    handler: "PUT /api/github/pulls/[number]/merge",
    kind: "bad-input",
    name: "a conflict",
    path: `/api/github/pulls/12/merge?${GADGET}`,
    json: { merge_method: "merge", sha: "c0ffee" },
    upstream: [
      send("PUT", `${PULLS}/12/merge`, '"sha":"c0ffee"', { message: "Pull Request is not mergeable", documentation_url: DOCS }, 405),
    ],
  },
  {
    handler: "PUT /api/github/pulls/[number]/merge",
    kind: "bad-input",
    name: "a head that moved since the page showed it",
    path: `/api/github/pulls/12/merge?${GADGET}`,
    json: { merge_method: "rebase", sha: "c0ffee" },
    upstream: [
      send(
        "PUT",
        `${PULLS}/12/merge`,
        '"merge_method":"rebase"',
        { message: "Head branch was modified. Review and try the merge again.", documentation_url: DOCS },
        409,
      ),
    ],
  },
  {
    handler: "PUT /api/github/pulls/[number]/merge",
    kind: "bad-input",
    name: "a merge method that GitHub doesn't have",
    path: `/api/github/pulls/12/merge?${GADGET}`,
    json: { merge_method: "fast-forward", sha: "c0ffee" },
    upstream: [
      send(
        "PUT",
        `${PULLS}/12/merge`,
        '"merge_method":"fast-forward"',
        { message: 'Invalid request.\n\n"fast-forward" is not a member of ["merge", "squash", "rebase"].', documentation_url: DOCS },
        422,
      ),
    ],
  },
  { handler: "PUT /api/github/pulls/[number]/merge", kind: "bad-input", name: "no owner", path: "/api/github/pulls/12/merge?repo=gadget", json: {} },

  {
    handler: "PATCH /api/github/pulls/[number]/state",
    kind: "success",
    name: "closes it",
    path: `/api/github/pulls/12/state?${GADGET}`,
    json: { state: "closed" },
    upstream: [
      send("PATCH", `${PULLS}/12`, '"state":"closed"', { ...PULL, state: "closed", closed_at: "2026-01-04T09:00:00Z", updated_at: "2026-01-04T09:00:00Z" }),
    ],
  },
  {
    handler: "PATCH /api/github/pulls/[number]/state",
    kind: "success",
    name: "reopens it",
    path: `/api/github/pulls/10/state?${GADGET}`,
    json: { state: "open" },
    upstream: [send("PATCH", `${PULLS}/10`, '"state":"open"', { ...CLOSED, state: "open", closed_at: null })],
  },
  {
    handler: "PATCH /api/github/pulls/[number]/state",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/pulls/12/state?${GADGET}`,
    json: { state: "closed" },
  },
  {
    handler: "PATCH /api/github/pulls/[number]/state",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/pulls/12/state?${GADGET}`,
    json: { state: "closed" },
    upstream: [hidden(`${PULLS}/12`, "PATCH")],
  },
  {
    handler: "PATCH /api/github/pulls/[number]/state",
    kind: "bad-input",
    name: "a state that can't be set",
    path: `/api/github/pulls/12/state?${GADGET}`,
    json: { state: "merged" },
  },
];
