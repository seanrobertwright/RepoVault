import { AI_KEYS } from "../harness/ai-keys";
import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// Syncing a repo's history from GitHub, its progress, and the settings it reads.
//
// A sync answers at once and runs in the background, so each case that starts one waits
// until it has finished, with `settled`. Each of those cases syncs its own repo, so that
// an answer that a backend keeps in memory for a few minutes can't serve another case.

const CREATED = "2026-01-01T09:00:00.000+00:00";

/** A repo of Ada's that only one case syncs. */
const repo = (id: string, githubId: number, name: string) =>
  `INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, updatedAt) VALUES ` +
  `('${id}', ${githubId}, 'acme/${name}', '${name}', 'acme', 'https://github.com/acme/${name}', 'user-ada', '${CREATED}', '${CREATED}')`;

const job = (id: string, repoId: string, status: string, rest = "") =>
  `INSERT INTO SyncJob (id, repoId, kind, status, progress, lastError, startedAt, completedAt) VALUES ` +
  `('${id}', '${repoId}', 'full', '${status}', ${rest || "0, NULL"}, '${CREATED}', ${status === "running" ? "NULL" : `'${CREATED}'`})`;

/** A commit as GitHub's list of commits shows it. */
const commit = (sha: string, message: string, date: string, parents: string[], login: string | null = "grace"): Json => ({
  sha,
  commit: {
    author: { name: "Grace", email: "grace@example.com", date },
    committer: { name: "GitHub", email: "noreply@example.com", date },
    message,
  },
  author: login === null ? null : { login },
  committer: null,
  parents: parents.map((parent) => ({ sha: parent })),
});

const api = (path: string) => `https://api.github.com/repos/acme/${path}`;

/** GitHub's answer about the repo: its default branch, and when it was last pushed to. */
const probe = (name: string, pushedAt: string): Stub => ({
  method: "GET",
  url: api(name),
  reply: { json: { full_name: `acme/${name}`, default_branch: "main", pushed_at: pushedAt } },
});

const commitsPage = (name: string, page: number, commits: Json[], last: number | null = null): Stub => ({
  method: "GET",
  url: api(`${name}/commits?sha=main&per_page=100&page=${page}`),
  reply: {
    json: commits,
    headers: {
      "x-ratelimit-remaining": "4990",
      "x-ratelimit-reset": "1893456000",
      ...(last !== null && {
        link: `<${api(`${name}/commits?sha=main&per_page=100&page=${page + 1}`)}>; rel="next", <${api(`${name}/commits?sha=main&per_page=100&page=${last}`)}>; rel="last"`,
      }),
    },
  },
});

const list = (name: string, kind: "branches" | "tags", items: Json[]): Stub => ({
  method: "GET",
  url: api(`${name}/${kind}?per_page=100&page=1`),
  reply: { json: items },
});

/** How many commits the default branch has, from the last page of a list of one per page. */
const commitCount = (name: string, count: number | null): Stub => ({
  method: "GET",
  url: api(`${name}/commits?per_page=1&sha=main`),
  reply: {
    json: [],
    ...(count !== null && {
      headers: {
        link: `<${api(`${name}/commits?per_page=1&sha=main&page=2`)}>; rel="next", <${api(`${name}/commits?per_page=1&sha=main&page=${count}`)}>; rel="last"`,
      },
    }),
  },
});

/** GitHub's GraphQL answer for the pull request that brought in a commit, if any. */
const pullRequestOf = (name: string, sha: string, pull: Json | null): Stub => ({
  method: "POST",
  url: "https://api.github.com/graphql",
  bodyIncludes: `"oid":"${sha}"`,
  reply: {
    json: {
      data: {
        rateLimit: { cost: 1, remaining: 4900, resetAt: "2030-01-01T00:00:00Z", nodeCount: 1 },
        repository: {
          object: { oid: sha, associatedPullRequests: { nodes: pull === null ? [] : [pull] } },
        },
      },
    },
  },
});

const pull: { [key: string]: Json } = {
  number: 7,
  title: "Add the side road",
  state: "MERGED",
  url: "https://github.com/acme/fresh/pull/7",
  author: { login: "grace" },
  baseRefName: "main",
  headRefName: "side-road",
  mergedAt: "2026-01-04T10:00:00Z",
  closedAt: "2026-01-04T10:00:00Z",
  createdAt: "2026-01-03T10:00:00Z",
  updatedAt: "2026-01-04T10:00:01Z",
  mergeCommit: { oid: "sha-merge" },
};

/**
 * Also a row while the classification that a finished sync starts still holds the repo's
 * lock, so that the case never reads the lock half way.
 */
const classifying = (repoId: string) =>
  `OR EXISTS (SELECT 1 FROM ClassifierLock WHERE repoId = '${repoId}')`;

/**
 * A row until the sync this case started has failed, or has finished and laid out its
 * newest commit. A sync lays out its commits after it has finished.
 */
const synced = (repoId: string, tip: string, startedBefore = "") => {
  const ours = `repoId = '${repoId}'${startedBefore && ` AND id <> '${startedBefore}'`}`;
  return (
    `SELECT 1 WHERE NOT (EXISTS (SELECT 1 FROM SyncJob WHERE ${ours} AND status = 'failed') ` +
    `OR (EXISTS (SELECT 1 FROM SyncJob WHERE ${ours} AND status = 'completed') ` +
    `AND EXISTS (SELECT 1 FROM CommitLayout WHERE repoId = '${repoId}' AND commitSha = '${tip}'))) ` +
    classifying(repoId)
  );
};

/** A row until the sync this case started has finished, either way. */
const finished = (repoId: string, startedBefore = "") =>
  `SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM SyncJob WHERE repoId = '${repoId}' ${startedBefore && `AND id <> '${startedBefore}'`} ` +
  `AND status IN ('completed', 'failed')) ` +
  classifying(repoId);

/**
 * A history of five commits over two pages: a side road merged back, and a first
 * commit whose parent is older than the history GitHub was asked for.
 */
const FRESH_PAGE_1 = [
  commit("sha-merge", "Merge the side road\n\nIt goes back to main.", "2026-01-04T10:00:00Z", ["sha-main", "sha-side"]),
  commit("sha-side", "Take the side road", "2026-01-03T10:00:00Z", ["sha-start"], null),
  commit("sha-main", `Stay on main ${"and keep going ".repeat(30)}`, "2026-01-02T10:00:00Z", ["sha-start"]),
];
const FRESH_PAGE_2 = [commit("sha-start", "Start", "2026-01-01T10:00:00Z", ["sha-older"])];

const FRESH: Stub[] = [
  probe("fresh", "2026-01-04T10:00:00Z"),
  commitsPage("fresh", 1, FRESH_PAGE_1, 2),
  commitsPage("fresh", 2, FRESH_PAGE_2),
  list("fresh", "branches", [
    { name: "main", commit: { sha: "sha-merge" }, protected: true },
    { name: "side-road", commit: { sha: "sha-side" }, protected: false },
  ]),
  list("fresh", "tags", [{ name: "v1.0.0", commit: { sha: "sha-main" } }]),
  pullRequestOf("fresh", "sha-merge", pull),
  pullRequestOf("fresh", "sha-side", { ...pull, title: "Add the side road (renamed)", mergeCommit: null }),
  pullRequestOf("fresh", "sha-main", null),
  pullRequestOf("fresh", "sha-start", null),
  commitCount("fresh", 57),
];

/** A repo synced before, whose main branch might since have been pushed over. */
const syncedBefore = (repoId: string, githubId: number, name: string) => [
  repo(repoId, githubId, name),
  `INSERT INTO "Commit" (sha, repoId, authorName, authorEmail, authoredAt, committerName, committerEmail, committedAt, message) VALUES ` +
    `('sha-base', '${repoId}', 'Grace', 'grace@example.com', '${CREATED}', 'Grace', 'grace@example.com', '${CREATED}', 'Base'), ` +
    `('sha-old-tip', '${repoId}', 'Grace', 'grace@example.com', '2026-01-02T09:00:00.000+00:00', 'Grace', 'grace@example.com', '2026-01-02T09:00:00.000+00:00', 'Pushed over')`,
  `INSERT INTO CommitParent (repoId, childSha, parentSha, parentIndex) VALUES ('${repoId}', 'sha-old-tip', 'sha-base', 0)`,
  `INSERT INTO Branch (id, repoId, name, headSha, isDefault, updatedAt) VALUES ('branch-${name}', '${repoId}', 'main', 'sha-old-tip', 1, '${CREATED}')`,
  `INSERT INTO GitTag (id, repoId, name, targetSha) VALUES ('tag-${name}', '${repoId}', 'v0.1.0', 'sha-base')`,
  `INSERT INTO SyncState (repoId, lastSyncedTipSha, lastIncrementalAt, lastFullSyncAt, commitCountHint, totalBranches) VALUES ` +
    `('${repoId}', 'sha-old-tip', '2026-01-02T10:00:00.000+00:00', '2026-01-02T10:00:00.000+00:00', 2, 1)`,
  job(`job-${name}-before`, repoId, "completed", "2, NULL"),
];

const PUSHED: Stub[] = [
  probe("pushed", "2026-01-05T10:00:00Z"),
  commitsPage("pushed", 1, [
    commit("sha-new-tip", "Push again", "2026-01-05T10:00:00Z", ["sha-base"]),
    commit("sha-base", "Base", "2026-01-01T09:00:00Z", []),
  ]),
  list("pushed", "branches", [{ name: "main", commit: { sha: "sha-new-tip" }, protected: false }]),
  list("pushed", "tags", []),
  pullRequestOf("pushed", "sha-new-tip", null),
  pullRequestOf("pushed", "sha-base", null),
  commitCount("pushed", null),
];

/**
 * Ada's provider is OpenRouter and she has no Anthropic key, so a sync that brings new
 * commits doesn't classify them. Cases that show only what a sync stores use it.
 */
const NO_CLAUDE = "UPDATE ai_settings SET provider = 'openrouter', model = '', api_key = '' WHERE user_id = 'user-ada'";

/** A history of two commits, which Claude classifies after the sync with Ada's Anthropic key. */
const CLASSIFIED: Stub[] = [
  probe("classified", "2026-01-02T10:00:00Z"),
  commitsPage("classified", 1, [
    commit("sha-c-fix", "Fix the parser", "2026-01-02T10:00:00Z", ["sha-c-start"]),
    commit("sha-c-start", "Start", "2026-01-01T10:00:00Z", []),
  ]),
  list("classified", "branches", [{ name: "main", commit: { sha: "sha-c-fix" }, protected: false }]),
  list("classified", "tags", []),
  pullRequestOf("classified", "sha-c-fix", null),
  pullRequestOf("classified", "sha-c-start", null),
  commitCount("classified", null),
  ...["sha-c-fix", "sha-c-start"].map(
    (sha): Stub => ({
      method: "GET",
      url: api(`classified/commits/${sha}`),
      reply: { json: { sha, files: [{ filename: "src/parser.rs", additions: 2, deletions: 1, status: "modified" }] } },
    }),
  ),
  {
    method: "POST",
    url: "https://api.anthropic.com/v1/messages",
    headers: { "x-api-key": AI_KEYS.ada },
    bodyIncludes: "claude-haiku-4-5-20251001",
    reply: {
      json: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-haiku-4-5-20251001",
        content: [
          {
            type: "text",
            text: JSON.stringify({
              results: [
                { sha: "sha-c-fix", type: "fix", domains: [], explanation: null },
                { sha: "sha-c-start", type: "chore", domains: [], explanation: null },
              ],
            }),
          },
        ],
        stop_reason: "end_turn",
        usage: { input_tokens: 700, output_tokens: 60 },
      },
    },
  },
];

/** A row until the sync of repo-classified has finished and its commits are classified. */
const classified =
  "SELECT 1 WHERE NOT (EXISTS (SELECT 1 FROM SyncJob WHERE repoId = 'repo-classified' AND status = 'completed') " +
  "AND (SELECT count(*) FROM CommitClassification WHERE repoId = 'repo-classified' AND status = 'classified') = 2 " +
  "AND NOT EXISTS (SELECT 1 FROM ClassifierLock WHERE repoId = 'repo-classified'))";

const SYNC = "/api/sync/repo/acme/alpha";
const STATUS = "/api/sync/repo/acme/alpha/status";

const settings = (userId: string, values: string) =>
  `INSERT INTO UserSettings (id, userId, updatedAt, syncInterval, glowLevel, trendingRepoCount, recommendedRepoCount, ` +
  `scoutMinRepos, lastSyncedAt, securityStalenessDays, securityDefaultPreset, forkStalenessThreshold, enableAiExplanations, ` +
  `graphStalenessMs, aiDailyCapCents) VALUES ('settings-${userId}', '${userId}', '${CREATED}', ${values})`;

const ADA_SETTINGS = settings(
  "user-ada",
  `21600000, 'light', 15, 20, 10, '2026-01-03T08:00:00.000+00:00', 14, 'quick', 20, 1, 60000, 250`,
);
const BOB_SETTINGS = settings(
  "user-bob",
  `604800000, 'heavy', 100, 30, 20, '2026-01-02T08:00:00.000+00:00', 7, 'custom', 50, 0, 3600000, 900`,
);

const SETTINGS = "/api/settings/sync";
/** The seed gives Ada and Bob settings of their own; these cases start without them. */
const NO_SETTINGS = "DELETE FROM UserSettings";

export const syncCases: ContractCase[] = [
  // Starting a sync.
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "success",
    name: "a first sync stores the commits, branches, tags, pull requests and layout",
    path: "/api/sync/repo/acme/fresh",
    sql: [repo("repo-fresh", 2001, "fresh"), NO_CLAUDE],
    upstream: FRESH,
    settled: synced("repo-fresh", "sha-merge"),
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "success",
    name: "a sync after a force push adds the new commits and marks those left behind",
    path: "/api/sync/repo/acme/pushed",
    sql: [...syncedBefore("repo-pushed", 2002, "pushed"), NO_CLAUDE],
    upstream: PUSHED,
    settled: synced("repo-pushed", "sha-new-tip", "job-pushed-before"),
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "success",
    name: "a sync that brings new commits then classifies them with Claude Haiku",
    path: "/api/sync/repo/acme/classified",
    sql: [repo("repo-classified", 2006, "classified")],
    upstream: CLASSIFIED,
    settled: classified,
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "success",
    name: "a repo not pushed to since its last sync is left as it is",
    path: "/api/sync/repo/acme/quiet",
    sql: syncedBefore("repo-quiet", 2005, "quiet"),
    upstream: [probe("quiet", "2026-01-02T09:30:00Z")],
    settled: finished("repo-quiet", "job-quiet-before"),
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "success",
    name: "a rate limit pauses the sync, which then goes on from the same page",
    path: "/api/sync/repo/acme/limited",
    sql: [repo("repo-limited", 2003, "limited"), NO_CLAUDE],
    upstream: [
      probe("limited", "2026-01-04T10:00:00Z"),
      // Asked once, so a sync that started again from the first page would fail.
      {
        ...commitsPage("limited", 1, [commit("sha-second", "Second", "2026-01-02T10:00:00Z", ["sha-first"])], 2),
        times: 1,
      },
      {
        method: "GET",
        url: api("limited/commits?sha=main&per_page=100&page=2"),
        times: 1,
        // The limit ended a moment ago.
        reply: {
          status: 403,
          headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1" },
          json: { message: "API rate limit exceeded" },
        },
      },
      commitsPage("limited", 2, [commit("sha-first", "First", "2026-01-01T10:00:00Z", [])]),
      list("limited", "branches", [{ name: "main", commit: { sha: "sha-second" }, protected: false }]),
      list("limited", "tags", []),
      pullRequestOf("limited", "sha-second", null),
      pullRequestOf("limited", "sha-first", null),
      commitCount("limited", null),
    ],
    settled: synced("repo-limited", "sha-second"),
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "success",
    name: "a sync that a restart ended can be retried, and one that GitHub refuses fails",
    path: "/api/sync/repo/acme/gone",
    sql: [repo("repo-gone", 2004, "gone"), job("job-ended", "repo-gone", "failed", "40, 'server restart'")],
    upstream: [
      {
        method: "GET",
        url: api("gone"),
        reply: { status: 404, json: { message: "Not Found" } },
      },
    ],
    settled: finished("repo-gone", "job-ended"),
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "bad-input",
    name: "a repo with a sync already running answers with that sync",
    path: SYNC,
    sql: [job("job-running", "repo-alpha", "running", "300, NULL")],
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "bad-input",
    name: "a repo that is not saved",
    path: "/api/sync/repo/acme/missing",
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "other-user",
    name: "another user's repo",
    path: "/api/sync/repo/bobs/gamma",
  },
  {
    handler: "POST /api/sync/repo/[owner]/[name]",
    kind: "signed-out",
    name: "signed out",
    path: SYNC,
  },

  // Its progress.
  {
    handler: "GET /api/sync/repo/[owner]/[name]/status",
    kind: "success",
    name: "a repo never synced is idle",
    path: STATUS,
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/status",
    kind: "success",
    name: "the latest sync, paused by a rate limit",
    path: STATUS,
    sql: [
      job("job-old", "repo-alpha", "failed", "10, 'server restart'"),
      `INSERT INTO SyncJob (id, repoId, kind, status, progress, total, lastError, startedAt) VALUES ` +
        `('job-new', 'repo-alpha', 'full', 'running', 300, 2000, 'Rate limited, resuming at 14:05', '2026-01-02T09:00:00.000+00:00')`,
    ],
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/status",
    kind: "success",
    name: "a failed sync and its error",
    path: STATUS,
    sql: [job("job-failed", "repo-alpha", "failed", "40, 'server restart'")],
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/status",
    kind: "bad-input",
    name: "a repo that is not saved",
    path: "/api/sync/repo/acme/missing/status",
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/status",
    kind: "other-user",
    name: "another user's repo",
    path: "/api/sync/repo/bobs/gamma/status",
    sql: [job("job-bob", "repo-bob", "running", "5, NULL")],
  },
  {
    handler: "GET /api/sync/repo/[owner]/[name]/status",
    kind: "signed-out",
    name: "signed out",
    path: STATUS,
  },

  // The settings that syncing and other pages read.
  {
    handler: "GET /api/settings/sync",
    kind: "success",
    name: "the defaults, before the user changes anything",
    path: SETTINGS,
    sql: [NO_SETTINGS],
  },
  {
    handler: "GET /api/settings/sync",
    kind: "success",
    name: "the user's own settings",
    path: SETTINGS,
    sql: [NO_SETTINGS, ADA_SETTINGS, BOB_SETTINGS],
  },
  {
    handler: "GET /api/settings/sync",
    kind: "other-user",
    name: "another user's settings are not shown",
    path: SETTINGS,
    sql: [NO_SETTINGS, BOB_SETTINGS],
  },
  {
    handler: "GET /api/settings/sync",
    kind: "bad-input",
    name: "a user named in the query is ignored",
    path: `${SETTINGS}?userId=user-bob`,
    sql: [NO_SETTINGS, BOB_SETTINGS],
  },
  {
    handler: "GET /api/settings/sync",
    kind: "signed-out",
    name: "signed out",
    path: SETTINGS,
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "success",
    name: "the first change keeps the defaults of the rest",
    path: SETTINGS,
    sql: [NO_SETTINGS],
    json: { graphStalenessMs: 900000, glowLevel: "heavy", syncInterval: 21600000 },
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "success",
    name: "changes every setting it is sent",
    path: SETTINGS,
    sql: [NO_SETTINGS, ADA_SETTINGS],
    json: {
      syncInterval: 604800000,
      lastSyncedAt: "2026-01-05T10:00:00.000Z",
      glowLevel: "off",
      trendingRepoCount: 100,
      recommendedRepoCount: 5,
      scoutMinRepos: 3,
      securityStalenessDays: 60,
      securityDefaultPreset: "full",
      forkStalenessThreshold: 5,
      enableAiExplanations: false,
      aiDailyCapCents: 0,
      graphStalenessMs: 0,
    },
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "success",
    name: "values outside the choices are left as they were",
    path: SETTINGS,
    sql: [NO_SETTINGS, ADA_SETTINGS],
    json: { glowLevel: "blinding", trendingRepoCount: 7, recommendedRepoCount: "ten", enableAiExplanations: "yes" },
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "other-user",
    name: "changes only the user's own settings",
    path: SETTINGS,
    sql: [NO_SETTINGS, ADA_SETTINGS, BOB_SETTINGS],
    json: { glowLevel: "medium" },
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "bad-input",
    name: "a daily AI cap below zero",
    path: SETTINGS,
    sql: [NO_SETTINGS, ADA_SETTINGS],
    json: { aiDailyCapCents: -1, glowLevel: "off" },
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "bad-input",
    name: "a graph staleness that is not one of the choices",
    path: SETTINGS,
    sql: [NO_SETTINGS, ADA_SETTINGS],
    json: { graphStalenessMs: 12345 },
  },
  {
    handler: "PUT /api/settings/sync",
    kind: "signed-out",
    name: "signed out",
    path: SETTINGS,
    json: { glowLevel: "off" },
  },
];
