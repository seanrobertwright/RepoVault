import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";
import { answer, github, hidden, rateLimited, tokenRefused } from "./github-stubs";

// The user's GitHub notifications. They are the user's own on GitHub, so "another user"
// is Bob, whom GitHub answers for with his own token, or a thread GitHub doesn't show him.

const notification = (
  id: string,
  reason: string,
  type: string,
  url: string | null,
  updatedAt: string,
  unread = true,
): Json => ({
  id,
  reason,
  unread,
  updated_at: updatedAt,
  subject: { title: `${reason} ${id}`, type, url, latest_comment_url: null },
  repository: { id: 7, full_name: "acme/gadget", owner: { login: "acme" }, name: "gadget" },
  url: `https://api.github.com/notifications/threads/${id}`,
});

const API = "https://api.github.com/repos/acme/gadget";

/**
 * In GitHub's order, newest first. Sorted by priority they come out as: review_requested;
 * author and mention, which were updated at the same time and keep GitHub's order; comment,
 * then subscribed, newest first; and ci_activity.
 */
const NOTIFICATIONS: Json[] = [
  notification("13942424151", "comment", "Commit", `${API}/commits/c0ffee`, "2026-01-04T09:00:00Z"),
  notification("2", "subscribed", "PullRequest", `${API}/pulls/5`, "2026-01-03T09:00:00Z", false),
  notification("3", "author", "Release", `${API}/releases/3`, "2026-01-02T09:00:00Z"),
  notification("4", "mention", "Issue", `${API}/issues/9`, "2026-01-02T09:00:00Z"),
  notification("5", "ci_activity", "CheckSuite", null, "2026-01-01T12:00:00Z"),
  notification("6", "review_requested", "PullRequest", `${API}/pulls/7`, "2026-01-01T09:00:00Z"),
];

const LIST = "/notifications?all=false&participating=false&page=1&per_page=30";

/** GitHub's answer to marking threads read: 205 and no body. */
const reset = (method: string, path: string): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  reply: { status: 205 },
});

export const notificationCases: ContractCase[] = [
  {
    handler: "GET /api/github/notifications",
    kind: "success",
    name: "the user's notifications, most urgent first, with links into the app",
    path: "/api/github/notifications",
    upstream: [github(LIST, NOTIFICATIONS, { "x-ratelimit-remaining": "4999" })],
  },
  {
    handler: "GET /api/github/notifications",
    kind: "success",
    name: "a full page of every notification the user takes part in",
    path: "/api/github/notifications?all=true&participating=true&page=2&per_page=2",
    upstream: [
      github("/notifications?all=true&participating=true&page=2&per_page=2", NOTIFICATIONS.slice(0, 2)),
    ],
  },
  { handler: "GET /api/github/notifications", kind: "signed-out", name: "signed out", path: "/api/github/notifications" },
  {
    handler: "GET /api/github/notifications",
    kind: "other-user",
    name: "another user's, which GitHub answers for their token",
    as: "user-bob",
    path: "/api/github/notifications",
    upstream: [github(LIST, [])],
  },
  {
    handler: "GET /api/github/notifications",
    kind: "bad-input",
    name: "a per_page above 100",
    path: "/api/github/notifications?per_page=500",
    upstream: [github("/notifications?all=false&participating=false&page=1&per_page=500", [])],
  },
  {
    handler: "GET /api/github/notifications",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/notifications",
    upstream: [rateLimited(LIST)],
  },
  {
    handler: "GET /api/github/notifications",
    kind: "bad-input",
    name: "a user without a GitHub token",
    path: "/api/github/notifications",
    sql: ["UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'"],
  },
  {
    handler: "GET /api/github/notifications/unread-count",
    kind: "success",
    name: "the number of unread notifications",
    path: "/api/github/notifications/unread-count",
    upstream: [github("/notifications?all=false&per_page=100", NOTIFICATIONS.slice(0, 3))],
  },
  {
    handler: "GET /api/github/notifications/unread-count",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/notifications/unread-count",
  },
  {
    handler: "GET /api/github/notifications/unread-count",
    kind: "other-user",
    name: "another user's, which GitHub answers for their token",
    as: "user-bob",
    path: "/api/github/notifications/unread-count",
    upstream: [github("/notifications?all=false&per_page=100", [])],
  },
  {
    handler: "GET /api/github/notifications/unread-count",
    kind: "bad-input",
    name: "ignores a parameter asking for read ones too",
    path: "/api/github/notifications/unread-count?all=true",
    upstream: [github("/notifications?all=false&per_page=100", NOTIFICATIONS.slice(0, 1))],
  },
  {
    handler: "PATCH /api/github/notifications/[threadId]/read",
    kind: "success",
    name: "a thread with an ID beyond 32 bits",
    path: "/api/github/notifications/13942424151/read",
    upstream: [reset("PATCH", "/notifications/threads/13942424151")],
  },
  {
    handler: "PATCH /api/github/notifications/[threadId]/read",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/notifications/6/read",
  },
  {
    handler: "PATCH /api/github/notifications/[threadId]/read",
    kind: "other-user",
    name: "a thread that GitHub doesn't show the user",
    as: "user-bob",
    path: "/api/github/notifications/6/read",
    upstream: [hidden("/notifications/threads/6", "PATCH")],
  },
  {
    handler: "PATCH /api/github/notifications/[threadId]/read",
    kind: "bad-input",
    name: "a thread ID that is not a number",
    path: "/api/github/notifications/six/read",
  },
  {
    handler: "PATCH /api/github/notifications/[threadId]/read",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts, which is forgotten",
    path: "/api/github/notifications/6/read",
    upstream: [tokenRefused("/notifications/threads/6", "PATCH")],
  },
  {
    handler: "PUT /api/github/notifications/read-all",
    kind: "success",
    name: "every notification",
    path: "/api/github/notifications/read-all",
    json: {},
    upstream: [answer("PUT", "/notifications", { message: "Marking notifications as read." }, { status: 202 })],
  },
  {
    handler: "PUT /api/github/notifications/read-all",
    kind: "success",
    name: "one repo's notifications",
    path: "/api/github/notifications/read-all",
    json: { repo: "acme/gadget" },
    upstream: [reset("PUT", "/repos/acme/gadget/notifications")],
  },
  {
    handler: "PUT /api/github/notifications/read-all",
    kind: "success",
    name: "a body that is not JSON marks every notification read",
    path: "/api/github/notifications/read-all",
    text: "everything",
    upstream: [reset("PUT", "/notifications")],
  },
  {
    handler: "PUT /api/github/notifications/read-all",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/notifications/read-all",
    json: {},
  },
  {
    handler: "PUT /api/github/notifications/read-all",
    kind: "other-user",
    name: "a repo that GitHub doesn't show the user",
    as: "user-bob",
    path: "/api/github/notifications/read-all",
    json: { repo: "acme/gadget" },
    upstream: [hidden("/repos/acme/gadget/notifications", "PUT")],
  },
  {
    handler: "PUT /api/github/notifications/read-all",
    kind: "bad-input",
    name: "a repo that is not owner/name",
    path: "/api/github/notifications/read-all",
    json: { repo: "gadget" },
    upstream: [hidden("/repos/gadget//notifications", "PUT")],
  },
];
