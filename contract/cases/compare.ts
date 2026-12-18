import type { ContractCase } from "../harness/case";

/** Every handler for saved comparisons. */
export const compareCases: ContractCase[] = [
  {
    handler: "GET /api/compare",
    kind: "success",
    name: "newest first, with the names of their repos",
    sql: [
      `INSERT INTO Comparison (id, title, repoIds, userId, createdAt)
       VALUES ('comparison-newer', 'beta alone', '["repo-beta","github:acme/delta"]', 'user-ada',
               '2026-01-05T09:00:00.000+00:00')`,
    ],
    path: "/api/compare",
  },
  { handler: "GET /api/compare", kind: "signed-out", name: "signed out", path: "/api/compare" },
  {
    handler: "GET /api/compare",
    kind: "other-user",
    name: "another user sees only their own, with only the names of repos saved by others",
    as: "user-bob",
    path: "/api/compare",
  },
  {
    handler: "GET /api/compare",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/compare?userId=user-bob",
  },

  {
    handler: "POST /api/compare",
    kind: "success",
    name: "the user's own repos, with a title",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "repo-beta"], title: "Versus" },
  },
  {
    handler: "POST /api/compare",
    kind: "success",
    name: "a repo that is only on GitHub, without a title",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "github:acme/unsaved"] },
  },
  {
    handler: "POST /api/compare",
    kind: "signed-out",
    name: "signed out",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "repo-beta"] },
  },
  {
    handler: "POST /api/compare",
    kind: "other-user",
    name: "another user's repo",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "repo-bob"], title: "Versus" },
  },
  {
    handler: "POST /api/compare",
    kind: "other-user",
    name: "ignores a field naming another user",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "repo-beta"], userId: "user-bob" },
  },
  {
    handler: "POST /api/compare",
    kind: "bad-input",
    name: "an unknown repo",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "missing"] },
  },
  {
    handler: "POST /api/compare",
    kind: "bad-input",
    name: "one repo",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha"] },
  },
  {
    handler: "POST /api/compare",
    kind: "bad-input",
    name: "five repos",
    path: "/api/compare",
    json: { repoIds: ["repo-alpha", "repo-beta", "github:a/b", "github:c/d", "github:e/f"] },
  },
  {
    handler: "POST /api/compare",
    kind: "bad-input",
    name: "IDs that are not text",
    path: "/api/compare",
    json: { repoIds: [1, 2] },
  },
  {
    handler: "POST /api/compare",
    kind: "bad-input",
    name: "no IDs",
    path: "/api/compare",
    json: { title: "Empty" },
  },
  {
    handler: "POST /api/compare",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/compare",
    text: "{",
  },

  {
    handler: "GET /api/compare/[id]",
    kind: "success",
    name: "with the user's repos",
    path: "/api/compare/comparison-ada",
  },
  {
    handler: "GET /api/compare/[id]",
    kind: "other-user",
    name: "only public details of another user's repo in it",
    as: "user-bob",
    path: "/api/compare/comparison-bob",
  },
  {
    handler: "GET /api/compare/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/compare/comparison-ada",
  },
  {
    handler: "GET /api/compare/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/compare/comparison-bob",
  },
  {
    handler: "GET /api/compare/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/compare/missing",
  },

  {
    handler: "DELETE /api/compare/[id]",
    kind: "success",
    name: "the repos in it stay saved",
    path: "/api/compare/comparison-ada",
  },
  {
    handler: "DELETE /api/compare/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/compare/comparison-ada",
  },
  {
    handler: "DELETE /api/compare/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/compare/comparison-bob",
  },
  {
    handler: "DELETE /api/compare/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/compare/missing",
  },
];
