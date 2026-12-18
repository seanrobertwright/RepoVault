import type { ContractCase } from "../harness/case";

const GRAPH = "/api/sync/repo/acme/alpha/graph";
const PAGE = "/api/pages/viewer/graph?owner=acme&repo=alpha";

/** A commit of repo-alpha as a sync writes it, made by Grace and committed at `at`. */
const commit = (sha: string, message: string, at: string, unreachable = 0) =>
  `INSERT INTO "Commit" (sha, repoId, authorName, authorEmail, authorLogin, authoredAt, committerName, ` +
  `committerEmail, committedAt, message, unreachable) VALUES ('${sha}', 'repo-alpha', 'Grace', ` +
  `'grace@example.com', NULL, '${at}', 'Grace', 'grace@example.com', '${at}', '${message}', ${unreachable})`;

const parent = (child: string, parentSha: string, index: number) =>
  `INSERT INTO CommitParent (repoId, childSha, parentSha, parentIndex) VALUES ('repo-alpha', '${child}', '${parentSha}', ${index})`;

const stored = (sha: string, lane: number, row: number, version = 1) =>
  `INSERT INTO CommitLayout (repoId, commitSha, x, y, laneIdx, layoutVersion) VALUES ('repo-alpha', '${sha}', ${lane}, ${row}, ${lane}, ${version})`;

const settings = (userId: string, explanations: number) =>
  `INSERT INTO UserSettings (id, userId, enableAiExplanations, updatedAt) VALUES ('settings-${userId}', '${userId}', ${explanations}, '2026-01-01T09:00:00.000+00:00') ON CONFLICT(userId) DO UPDATE SET enableAiExplanations = excluded.enableAiExplanations`;

/**
 * Where the seeded commits were laid out before, in places the layout wouldn't give them,
 * so an answer that shows them wasn't computed again.
 */
const STORED_ELSEWHERE = [stored("sha-first", 2, 7), stored("sha-second", 3, 9)];

/**
 * A branch off the first commit, merged into the second, a commit that a force push left
 * unreachable, a tag, a classified commit, the last sync, and the user's choice to see AI
 * explanations. The first two commits were laid out before.
 */
const HISTORY = [
  commit("sha-side", "Try a side road\n\n\n  Then come back  \nfor good", "2026-01-01T12:00:00.000+00:00"),
  parent("sha-side", "sha-first", 0),
  commit("sha-merge", "Merge the side road", "2026-01-03T09:00:00.000+00:00"),
  parent("sha-merge", "sha-second", 0),
  parent("sha-merge", "sha-side", 1),
  commit("sha-lost", "Pushed over", "2026-01-02T12:00:00.000+00:00", 1),
  parent("sha-lost", "sha-second", 0),
  "UPDATE Branch SET headSha = 'sha-merge' WHERE id = 'branch-main'",
  `INSERT INTO Branch (id, repoId, name, headSha, isDefault, updatedAt) VALUES ('branch-side', 'repo-alpha', 'side', 'sha-side', 0, '2026-01-02T09:00:00.000+00:00')`,
  `INSERT INTO GitTag (id, repoId, name, targetSha) VALUES ('tag-v1', 'repo-alpha', 'v1.0.0', 'sha-second')`,
  `INSERT INTO CommitClassification (repoId, commitSha, types, domains, explanation, modelUsed, classifiedAt) ` +
    `VALUES ('repo-alpha', 'sha-merge', '["feat"]', '["graph"]', 'Joins the side road', 'claude-haiku-4-5', '2026-01-03T10:00:00.000+00:00')`,
  `INSERT INTO SyncState (repoId, lastIncrementalAt, lastFullSyncAt) VALUES ('repo-alpha', NULL, '2026-01-03T11:00:00.000+00:00')`,
  settings("user-ada", 1),
  stored("sha-first", 0, 0),
  stored("sha-second", 0, 1),
];

/** The commit graph, as the repo viewer and the graph page load it. */
export const graphCases: ContractCase[] = [
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "success",
    name: "the commits of a saved repo, laid out on the first visit",
    path: GRAPH,
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "success",
    name: "a stored layout is read, not computed again",
    path: GRAPH,
    // Bob's choice is his own.
    sql: [...STORED_ELSEWHERE, settings("user-bob", 1)],
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "success",
    name: "a layout of an older version is computed again",
    path: GRAPH,
    sql: [stored("sha-first", 2, 7, 0), stored("sha-second", 3, 9, 0)],
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "success",
    name: "merges, branches, tags, classifications and the last sync",
    path: GRAPH,
    sql: HISTORY,
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "signed-out",
    name: "signed out",
    path: GRAPH,
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "other-user",
    name: "another user's repo",
    as: "user-bob",
    path: GRAPH,
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "bad-input",
    name: "a repo that is not saved",
    path: "/api/sync/repo/acme/missing/graph",
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/graph",
    kind: "success",
    name: "a history that can't be laid out shows what is stored, without lines to the rest",
    path: GRAPH,
    // Each commit is the other's parent. Git makes no such history.
    sql: [parent("sha-first", "sha-second", 0), stored("sha-second", 0, 0)],
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "bad-input",
    name: "an empty repo name",
    path: "/api/pages/viewer/graph?owner=acme&repo=",
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "success",
    name: "a stored layout with merges, branches, tags, classifications and the last sync",
    path: PAGE,
    sql: HISTORY,
  },
  {
    handler: "GET /api/pages/viewer/graph",
    kind: "success",
    name: "a stored layout is read, not computed again",
    path: PAGE,
    sql: STORED_ELSEWHERE,
  },
];
