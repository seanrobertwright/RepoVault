import type { ContractCase } from "../harness/case";
import { hashOf, SESSION_COOKIE, stateCookie } from "../harness/sign-in";
import type { Stub } from "../harness/upstream";

// Sign-in has no Next.js version to compare with: Auth.js was replaced, not ported
// (intended-differences.json). The whole flow, across both backends, is in
// sign-in.test.ts.

const SESSION = "GET /api/auth/session";
const START = "GET /api/auth/signin/github";
const CALLBACK = "GET /api/auth/callback/github";
const SIGN_OUT = "POST /api/auth/signout";

/** Far in the future, in seconds since 1970. */
const LATER = 4_102_444_800;

const validState = (returnTo = "/repos") =>
  stateCookie({ state: "state-1", verifier: "verifier-1", returnTo, expires: LATER });

/** GitHub accepting the code and naming the user it belongs to. */
const github = (id: number, login: string): Stub[] => [
  {
    method: "POST",
    url: "https://github.com/login/oauth/access_token",
    bodyIncludes: "code_verifier=verifier-1",
    reply: { json: { access_token: "gho_contractNewToken0000000000000000", token_type: "bearer", scope: "repo,workflow" } },
  },
  {
    method: "GET",
    url: "https://api.github.com/user",
    reply: { json: { id, login, name: login, email: `${login}@example.com`, avatar_url: null } },
  },
];

/** A user signed in on another browser, whose session must outlive this one's sign-out. */
const sessionElsewhere = (userId: string) => `INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
  VALUES ('${hashOf(`${userId}-elsewhere`)}', '${userId}', '2999-01-01T00:00:00.000+00:00', '2026-01-01T09:00:00.000+00:00')`;

/** Puts entries on the allowlist: each is the entry and the GitHub ID it is bound to. */
const allowlist = (...entries: [entry: string, githubId: string | null][]) =>
  entries.map(([entry, githubId]) => `INSERT INTO allowlist_entry (entry, github_id)
    VALUES ('${entry}', ${githubId === null ? "NULL" : `'${githubId}'`})`);

export const authCases: ContractCase[] = [
  { handler: SESSION, kind: "success", name: "the signed-in user", path: "/api/auth/session" },
  {
    handler: SESSION,
    kind: "success",
    name: "a user whose GitHub token was refused",
    path: "/api/auth/session",
    sql: ["UPDATE Account SET access_token = NULL WHERE userId = 'user-ada'"],
  },
  { handler: SESSION, kind: "signed-out", name: "signed out", path: "/api/auth/session" },
  {
    handler: SESSION,
    kind: "bad-input",
    name: "sent by a page of another site",
    path: "/api/auth/session",
    headers: { "sec-fetch-site": "cross-site" },
  },
  {
    handler: SESSION,
    kind: "other-user",
    name: "ignores a parameter asking for another user",
    as: "user-bob",
    path: "/api/auth/session?userId=user-ada",
  },
  {
    handler: SESSION,
    kind: "bad-input",
    name: "a cookie that is not a session",
    path: "/api/auth/session",
    headers: { cookie: `${SESSION_COOKIE}=not-a-session` },
  },

  { handler: START, kind: "success", name: "sends the browser to GitHub", path: "/api/auth/signin/github?callbackUrl=%2Frepos" },
  { handler: START, kind: "signed-out", name: "signed out", path: "/api/auth/signin/github" },
  {
    handler: START,
    kind: "other-user",
    name: "already signed in as another user",
    as: "user-bob",
    path: "/api/auth/signin/github",
  },
  {
    handler: START,
    kind: "bad-input",
    name: "a return address on another site",
    path: "/api/auth/signin/github?callbackUrl=https%3A%2F%2Fevil.example%2F",
  },

  {
    handler: CALLBACK,
    kind: "success",
    name: "signs an existing user in by their GitHub ID",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState() },
    upstream: github(101, "ada-renamed"),
  },
  {
    handler: CALLBACK,
    kind: "success",
    name: "signs a new user in",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState("/") },
    upstream: github(103, "grace"),
  },
  {
    handler: CALLBACK,
    kind: "success",
    name: "a link from GitHub, which is cross-site",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState("/"), "sec-fetch-site": "cross-site" },
    upstream: github(103, "grace"),
  },
  {
    handler: CALLBACK,
    kind: "success",
    name: "an account whose GitHub ID is on the allowlist",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState() },
    upstream: github(101, "ada"),
    sql: allowlist(["101", "101"]),
  },
  {
    handler: CALLBACK,
    kind: "success",
    name: "a login on the allowlist becomes the GitHub ID of its first sign-in",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState("/") },
    upstream: github(103, "Grace"),
    sql: allowlist(["grace", null]),
  },
  {
    handler: CALLBACK,
    kind: "success",
    name: "a renamed account keeps the access its old login gave it",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState() },
    upstream: github(101, "ada-renamed"),
    sql: allowlist(["ada", "101"]),
  },
  {
    handler: CALLBACK,
    kind: "other-user",
    name: "an account that took a login the allowlist gave to another account",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState("/") },
    upstream: github(103, "ada"),
    sql: allowlist(["ada", "101"]),
  },
  {
    handler: CALLBACK,
    kind: "other-user",
    name: "an account that is not on the allowlist",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: validState("/") },
    upstream: github(103, "grace"),
    sql: allowlist(["102", "102"]),
  },
  {
    handler: CALLBACK,
    kind: "signed-out",
    name: "without the state cookie",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
  },
  {
    handler: CALLBACK,
    kind: "other-user",
    name: "a state from another browser",
    path: "/api/auth/callback/github?code=code-1&state=state-of-another-browser",
    headers: { cookie: validState() },
  },
  {
    handler: CALLBACK,
    kind: "bad-input",
    name: "an expired state",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: {
      cookie: stateCookie({ state: "state-1", verifier: "verifier-1", returnTo: "/repos", expires: 1_767_258_000 }),
    },
  },
  {
    handler: CALLBACK,
    kind: "bad-input",
    name: "a state cookie the server did not sign",
    path: "/api/auth/callback/github?code=code-1&state=state-1",
    headers: { cookie: `${validState().split(".")[0]}.bm90LWEtc2lnbmF0dXJl` },
  },
  {
    handler: CALLBACK,
    kind: "bad-input",
    name: "a code that GitHub refuses, such as one used before",
    path: "/api/auth/callback/github?code=used-code&state=state-1",
    headers: { cookie: validState() },
    upstream: [
      {
        method: "POST",
        url: "https://github.com/login/oauth/access_token",
        reply: { json: { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." } },
      },
    ],
  },
  {
    handler: CALLBACK,
    kind: "bad-input",
    name: "declined at GitHub",
    path: "/api/auth/callback/github?error=access_denied&state=state-1",
    headers: { cookie: validState() },
  },

  {
    handler: SIGN_OUT,
    kind: "success",
    name: "ends the session on the server",
    path: "/api/auth/signout",
    sql: [sessionElsewhere("user-ada")],
  },
  { handler: SIGN_OUT, kind: "signed-out", name: "signed out", path: "/api/auth/signout" },
  {
    handler: SIGN_OUT,
    kind: "other-user",
    name: "leaves the sessions of other users",
    as: "user-bob",
    path: "/api/auth/signout",
    sql: [sessionElsewhere("user-ada")],
  },
  {
    handler: SIGN_OUT,
    kind: "bad-input",
    name: "a cookie that is not a session",
    path: "/api/auth/signout",
    headers: { cookie: `${SESSION_COOKIE}=not-a-session` },
    sql: [sessionElsewhere("user-bob")],
  },
  {
    handler: SIGN_OUT,
    kind: "bad-input",
    name: "from a page of another site",
    path: "/api/auth/signout",
    headers: { origin: "https://evil.example" },
  },
  {
    handler: SIGN_OUT,
    kind: "bad-input",
    name: "without an origin",
    path: "/api/auth/signout",
    headers: { origin: null },
  },
];
