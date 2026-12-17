import type { ContractCase } from "../harness/case";
import { hashOf } from "../harness/sign-in";

// The Settings → Instance page is new in Rust, so there is no Next.js version to compare
// with. The suite starts the Rust server with SEARXNG_URL set (harness/rust-backend.ts),
// so every case shows an environment variable winning over a saved value.

const READ = "GET /api/settings/instance";
const CHANGE = "PATCH /api/settings/instance";
const PATH = "/api/settings/instance";

/** Puts entries on the allowlist: each is the entry and the GitHub ID it is bound to. */
const allowlist = (...entries: [entry: string, githubId: string | null][]) =>
  entries.map(([entry, githubId]) => `INSERT INTO allowlist_entry (entry, github_id)
    VALUES ('${entry}', ${githubId === null ? "NULL" : `'${githubId}'`})`);

/** Ada (GitHub ID 101) is the one person on the allowlist. */
const onlyAda = allowlist(["101", "101"]);
/** Ada and Bob (102) are both on the allowlist. */
const adaAndBob = allowlist(["101", "101"], ["bob", "102"]);

/** A value saved on the page before the case. */
const saved = (name: string, value: string) =>
  `INSERT INTO instance_setting (name, value) VALUES ('${name}', '${value}')`;

/** Bob signed in on another browser, whose session a new allowlist may end. */
const bobSignedIn = `INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
  VALUES ('${hashOf("bob-elsewhere")}', 'user-bob', '2999-01-01T00:00:00.000+00:00', '2026-01-01T09:00:00.000+00:00')`;

export const instanceCases: ContractCase[] = [
  {
    handler: READ,
    kind: "success",
    name: "one person on the allowlist may edit, and an environment variable wins",
    path: PATH,
    sql: [...onlyAda, saved("searxng_url", "http://saved.example"), saved("langfuse_public_key", "pk-lf-saved")],
  },
  {
    handler: READ,
    kind: "success",
    name: "several people on the allowlist make it read-only",
    path: PATH,
    sql: adaAndBob,
  },
  {
    handler: READ,
    kind: "success",
    name: "an empty allowlist makes it read-only",
    path: PATH,
  },
  { handler: READ, kind: "signed-out", name: "signed out", path: PATH, sql: onlyAda },
  {
    handler: READ,
    kind: "other-user",
    name: "someone other than the one person on the allowlist",
    as: "user-bob",
    path: PATH,
    sql: onlyAda,
  },
  {
    handler: READ,
    kind: "bad-input",
    name: "sent by a page of another site",
    path: PATH,
    sql: onlyAda,
    headers: { "sec-fetch-site": "cross-site" },
  },

  {
    handler: CHANGE,
    kind: "success",
    name: "the one person on the allowlist saves and removes values",
    path: PATH,
    sql: [...onlyAda, saved("langfuse_public_key", "pk-lf-old")],
    json: { langfuseBaseUrl: " https://cloud.langfuse.com ", langfusePublicKey: "" },
  },
  {
    handler: CHANGE,
    kind: "success",
    name: "adding a person to the allowlist asks first",
    path: PATH,
    sql: onlyAda,
    json: { allowlist: ["101", "bob"] },
  },
  {
    handler: CHANGE,
    kind: "success",
    name: "adding a person to the allowlist once confirmed makes it read-only",
    path: PATH,
    sql: onlyAda,
    json: { allowlist: ["101", "bob"], confirmed: true },
  },
  {
    handler: CHANGE,
    kind: "success",
    name: "taking yourself off the allowlist asks first",
    path: PATH,
    sql: onlyAda,
    json: { allowlist: ["grace"] },
  },
  {
    handler: CHANGE,
    kind: "success",
    name: "saving the allowlist ends the sessions of people it leaves out",
    path: PATH,
    sql: [...onlyAda, bobSignedIn],
    json: { allowlist: ["101"] },
  },
  { handler: CHANGE, kind: "signed-out", name: "signed out", path: PATH, sql: onlyAda, json: { langfusePublicKey: "pk" } },
  {
    handler: CHANGE,
    kind: "other-user",
    name: "someone other than the one person on the allowlist",
    as: "user-bob",
    path: PATH,
    sql: onlyAda,
    json: { langfusePublicKey: "pk-lf-bob" },
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "several people on the allowlist",
    path: PATH,
    sql: adaAndBob,
    json: { langfusePublicKey: "pk-lf-1" },
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "a setting an environment variable sets",
    path: PATH,
    sql: onlyAda,
    json: { searxngUrl: "http://other.example" },
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "an address that is not http or https",
    path: PATH,
    sql: onlyAda,
    json: { langfuseBaseUrl: "javascript:alert(1)" },
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "a path that is not a full path",
    path: PATH,
    sql: onlyAda,
    json: { claudePath: "claude" },
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "an allowlist entry that is not a github account",
    path: PATH,
    sql: onlyAda,
    json: { allowlist: ["101", "@bob"] },
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "malformed json",
    path: PATH,
    sql: onlyAda,
    text: "{",
  },
  {
    handler: CHANGE,
    kind: "bad-input",
    name: "without an origin",
    path: PATH,
    sql: onlyAda,
    json: { langfusePublicKey: "pk-lf-1" },
    headers: { origin: null },
  },
];
