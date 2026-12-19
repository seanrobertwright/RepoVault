import { AI_KEYS, encryptedForNext, encryptedForRust } from "./ai-keys";
import type { Seed } from "./database";

/**
 * The database every case starts from. Two users who each have their own repos,
 * collections, tags, projects, comparison and saved people. One of Ada's collections also holds a
 * repo of Bob's. Signing in is a separate step, so there are no sessions here.
 */
const CREATED = "2026-01-01T09:00:00.000+00:00";
const UPDATED = "2026-01-02T09:00:00.000+00:00";
const UPDATED_LATER = "2026-01-03T09:00:00.000+00:00";

const repo = (id: string, githubId: number, owner: string, name: string, userId: string, lastActivityAt: string) => ({
  id,
  githubId,
  fullName: `${owner}/${name}`,
  name,
  owner,
  description: `About ${name}`,
  url: `https://github.com/${owner}/${name}`,
  language: "Rust",
  stargazersCount: 12,
  lastActivityAt,
  userId,
  createdAt: CREATED,
  updatedAt: UPDATED,
});

/** A commit of repo-alpha as a sync writes it. */
const commit = (sha: string, message: string, committedAt: string) => ({
  sha,
  repoId: "repo-alpha",
  authorName: "Ada",
  authorEmail: "ada@example.com",
  authorLogin: "ada",
  authoredAt: committedAt,
  committerName: "Ada",
  committerEmail: "ada@example.com",
  committedAt,
  message,
});

const project = (id: string, name: string, userId: string, rest: Record<string, string | number | boolean> = {}) => ({
  id,
  name,
  userId,
  createdAt: CREATED,
  updatedAt: UPDATED,
  ...rest,
});

const membership = (id: string, projectId: string, repoId: string, status: string, sortOrder: number) => ({
  id,
  projectId,
  repoId,
  status,
  sortOrder,
  createdAt: CREATED,
  updatedAt: UPDATED,
});

/** A finding as a scan writes it. */
const finding = (testId: string, severity: string, message: string, line: number) => ({
  testId,
  testName: testId,
  severity,
  message,
  file: "install.sh",
  line,
});

const report = (id: string, userId: string, results: Record<string, string | number>) => ({
  id,
  userId,
  repoName: "acme/alpha",
  repoUrl: "https://github.com/acme/alpha",
  preset: "full",
  selectedTests: '["supply-chain","secrets"]',
  status: "completed",
  totalTests: 2,
  completedTests: 2,
  createdAt: CREATED,
  updatedAt: UPDATED,
  ...results,
});

/** Within the last day, so it counts toward today's AI spend. */
const RECENT = new Date(Date.now() - 60 * 60 * 1000).toISOString().replace("Z", "+00:00");

/** An AI call as the Next.js server records it, shared by everyone. */
const oldUsage = (id: number, feature: string, costEstimate: number, createdAt: string) => ({
  id,
  feature,
  provider: "anthropic",
  model: "claude-sonnet-4-20250514",
  inputTokens: 1000,
  outputTokens: 500,
  costEstimate,
  createdAt,
});

/** An AI call as the Rust server records it, for the user who made it. */
const usage = (
  id: number,
  userId: string | null,
  feature: string,
  [provider, model]: [string, string],
  costEstimate: number,
  createdAt: string,
) => ({
  id,
  user_id: userId,
  feature,
  provider,
  model,
  input_tokens: 2000,
  output_tokens: 400,
  cost_estimate: costEstimate,
  created_at: createdAt,
});

/**
 * An embedding for AI search, as serializeEmbedding in the deleted
 * src/lib/ai/embeddings.ts stored it: 32-bit numbers, least significant byte first. The
 * cases' query is [1, 0, 0, 0], so each one's similarity is easy to work out.
 */
const embedding = (values: number[]) => Buffer.from(new Float32Array(values).buffer);

const ADAS_MODEL: [string, string] = ["anthropic", "claude-sonnet-4-20250514"];
const BOBS_MODEL: [string, string] = ["openai-compat", "gpt-4o-mini"];

/** The piece of content an embedding is of: its repo, its kind and its ID. */
type Content = [repoFullName: string, contentType: string, contentId: string];

const EMBEDDING_MODEL = "claude-sonnet-4-20250514";

/** An embedding in the table that Next.js shares between everyone. */
const oldEmbedding = (id: number, [repoFullName, contentType, contentId]: Content, values: number[]) => ({
  id,
  repoFullName,
  contentType,
  contentId,
  embedding: embedding(values),
  model: EMBEDDING_MODEL,
  createdAt: CREATED,
});

/** An embedding as the Rust server stores it, for the user it belongs to. */
const userEmbedding = (id: number, userId: string, [repo_full_name, content_type, content_id]: Content, values: number[]) => ({
  id,
  user_id: userId,
  repo_full_name,
  content_type,
  content_id,
  embedding: embedding(values),
  model: EMBEDDING_MODEL,
  created_at: CREATED,
});

export const SEED: Seed = {
  User: [
    { id: "user-ada", name: "Ada", email: "ada@example.com", githubId: "101" },
    { id: "user-bob", name: "Bob", email: "bob@example.com", githubId: "102" },
  ],
  Account: [
    {
      id: "account-ada",
      userId: "user-ada",
      type: "oauth",
      provider: "github",
      providerAccountId: "101",
      access_token: "token-ada",
    },
    {
      id: "account-bob",
      userId: "user-bob",
      type: "oauth",
      provider: "github",
      providerAccountId: "102",
      access_token: "token-bob",
    },
  ],
  Repo: [
    // The latest activity was in the repo that was added second, which also has the most stars.
    repo("repo-alpha", 1001, "acme", "alpha", "user-ada", CREATED),
    { ...repo("repo-beta", 1002, "acme", "beta", "user-ada", UPDATED), stargazersCount: 34 },
    { ...repo("repo-bob", 1003, "bobs", "gamma", "user-bob", UPDATED), notes: "Only for Bob", source: "fork" },
  ],
  // Nothing has worked out yet where these go in the graph.
  Commit: [
    commit("sha-first", "Start", CREATED),
    commit("sha-second", "Go on\n\nAnd say why", UPDATED),
  ],
  CommitParent: [
    { repoId: "repo-alpha", childSha: "sha-second", parentSha: "sha-first", parentIndex: 0 },
  ],
  Branch: [
    {
      id: "branch-main",
      repoId: "repo-alpha",
      name: "main",
      headSha: "sha-second",
      isDefault: 1,
      updatedAt: UPDATED,
    },
  ],
  // The display order differs from the order of creation, names and update times.
  Collection: [
    {
      id: "collection-later",
      name: "Later",
      color: "#00ffff",
      sortOrder: 2,
      userId: "user-ada",
      createdAt: CREATED,
      updatedAt: UPDATED_LATER,
    },
    {
      id: "collection-older",
      name: "Older",
      color: "#00ffff",
      sortOrder: 1,
      userId: "user-ada",
      createdAt: CREATED,
      updatedAt: CREATED,
    },
    {
      id: "collection-work",
      name: "Work",
      description: "For the day job",
      icon: "briefcase",
      color: "#123456",
      sortOrder: 1,
      userId: "user-ada",
      createdAt: CREATED,
      updatedAt: UPDATED,
    },
    {
      id: "collection-bob",
      name: "Bob's",
      color: "#00ffff",
      sortOrder: 0,
      userId: "user-bob",
      createdAt: CREATED,
      updatedAt: UPDATED,
    },
  ],
  RepoCollection: [
    { id: "link-alpha-work", repoId: "repo-alpha", collectionId: "collection-work" },
    // Bob saved this repo first, and Ada has it in a collection of her own.
    { id: "link-bob-older", repoId: "repo-bob", collectionId: "collection-older" },
    { id: "link-bob-bob", repoId: "repo-bob", collectionId: "collection-bob" },
  ],
  Tag: [
    { id: "tag-rust", name: "rust", color: "#ff8800", userId: "user-ada", createdAt: CREATED },
    { id: "tag-archive", name: "archive", color: "#ff00ff", userId: "user-ada", createdAt: CREATED },
    { id: "tag-bob", name: "bob", color: "#ff00ff", userId: "user-bob", createdAt: CREATED },
  ],
  RepoTag: [
    { id: "label-alpha-rust", repoId: "repo-alpha", tagId: "tag-rust" },
    { id: "label-bob-bob", repoId: "repo-bob", tagId: "tag-bob" },
  ],
  // The display order differs from the order of creation and from the names.
  Project: [
    project("project-docs", "Docs", "user-ada", { sortOrder: 2 }),
    project("project-site", "Site", "user-ada", { sortOrder: 1, description: "The new site" }),
    project("project-pinned", "Zebra", "user-ada", { sortOrder: 3, isPinned: true }),
    project("project-archived", "Archived", "user-ada", { isArchived: true }),
    project("project-bob", "Bob's", "user-bob"),
  ],
  ProjectRepo: [
    membership("member-site-alpha", "project-site", "repo-alpha", "planned", 1),
    { ...membership("member-site-beta", "project-site", "repo-beta", "using", 0), notes: "For the parser" },
    membership("member-docs-beta", "project-docs", "repo-beta", "evaluating", 0),
    membership("member-bob-bob", "project-bob", "repo-bob", "using", 0),
  ],
  Comparison: [
    {
      id: "comparison-ada",
      title: "alpha vs beta",
      repoIds: JSON.stringify(["repo-alpha", "repo-beta"]),
      userId: "user-ada",
      createdAt: CREATED,
    },
    {
      // Saved when the API still took any IDs: one is Ada's, and one was never saved.
      id: "comparison-bob",
      title: "gamma and others",
      repoIds: JSON.stringify(["repo-bob", "repo-alpha", "github:acme/delta"]),
      userId: "user-bob",
      createdAt: CREATED,
    },
  ],
  // Ada's chat with Scout that has an answer, a newer one without messages, and Bob's.
  ChatSession: [
    { id: "chat-ada", title: "Rust parsers", userId: "user-ada", createdAt: CREATED, updatedAt: UPDATED },
    { id: "chat-ada-empty", title: "New Chat", userId: "user-ada", createdAt: UPDATED, updatedAt: UPDATED_LATER },
    { id: "chat-bob", title: "Bob's chat", userId: "user-bob", createdAt: CREATED, updatedAt: UPDATED },
  ],
  ChatMessage: [
    { id: "message-ada-question", sessionId: "chat-ada", role: "user", content: "A Rust parser?", createdAt: CREATED },
    {
      id: "message-ada-answer",
      sessionId: "chat-ada",
      role: "assistant",
      content: "Try acme/alpha.",
      repoResults: JSON.stringify([
        {
          repo: {
            githubId: 0,
            fullName: "acme/alpha",
            name: "alpha",
            owner: "acme",
            description: "About alpha",
            url: "https://github.com/acme/alpha",
            language: "Rust",
            stargazersCount: 12,
            forksCount: 1,
          },
          why: "Try acme/alpha.",
          relevanceScore: 0,
          relevantFeatures: ["parser"],
        },
      ]),
      createdAt: UPDATED,
    },
    { id: "message-bob-question", sessionId: "chat-bob", role: "user", content: "Bob's question", createdAt: CREATED },
  ],
  // Different daily AI limits.
  UserSettings: [
    { id: "settings-ada", userId: "user-ada", aiDailyCapCents: 300, updatedAt: UPDATED },
    { id: "settings-bob", userId: "user-bob", aiDailyCapCents: 1000, updatedAt: UPDATED },
  ],
  // The one row of AI settings that Next.js shares between everyone.
  AISettings: [
    {
      id: 1,
      provider: "anthropic",
      apiKey: encryptedForNext(AI_KEYS.shared),
      model: "claude-sonnet-4-20250514",
      endpointUrl: "",
      features: JSON.stringify({ codeReview: false }),
      updatedAt: UPDATED,
    },
  ],
  AIUsage: [oldUsage(1, "prSummary", 0.4, RECENT), oldUsage(2, "codeReview", 0.2, CREATED)],
  // Each user's own AI settings, with their own key and provider. Ada chose what the
  // shared row holds; Bob chose his own server.
  ai_settings: [
    {
      user_id: "user-ada",
      provider: "anthropic",
      model: "claude-sonnet-4-20250514",
      api_key: encryptedForRust(AI_KEYS.ada),
      endpoint_url: "",
      features: JSON.stringify({ codeReview: false }),
      moved_from_gemini_cli: 0,
      updated_at: UPDATED,
    },
    {
      user_id: "user-bob",
      provider: "openai-compat",
      model: "gpt-4o-mini",
      api_key: encryptedForRust(AI_KEYS.bob),
      endpoint_url: "https://llm.bob.example/v1",
      features: "{}",
      moved_from_gemini_cli: 0,
      updated_at: UPDATED,
    },
  ],
  ai_usage: [
    usage(1, "user-ada", "prSummary", ADAS_MODEL, 0.12, RECENT),
    usage(2, "user-ada", "codeReview", ADAS_MODEL, 0.3, CREATED),
    usage(3, "user-bob", "prSummary", BOBS_MODEL, 0.25, RECENT),
    // Made before usage had owners, so it counts for nobody.
    usage(4, null, "prSummary", ADAS_MODEL, 1, RECENT),
  ],
  // The embeddings that Next.js shares between everyone. Unique by repo and content, so
  // Bob's embedding of acme/alpha's README replaced Ada's.
  Embedding: [
    oldEmbedding(1, ["acme/alpha", "readme", "README.md"], [0, 1, 0, 0]),
    oldEmbedding(2, ["acme/alpha", "issue", "12"], [1, 0, 0, 0]),
    oldEmbedding(3, ["acme/beta", "readme", "README.md"], [0.5, 0.5, 0.5, 0.5]),
    oldEmbedding(4, ["bobs/gamma", "readme", "README.md"], [-1, 0, 0, 0]),
  ],
  // Each user's own embeddings. Both have one of acme/alpha's README.
  ai_embedding: [
    userEmbedding(1, "user-ada", ["acme/alpha", "readme", "README.md"], [3, 4, 0, 0]),
    userEmbedding(2, "user-ada", ["acme/alpha", "issue", "12"], [1, 0, 0, 0]),
    userEmbedding(3, "user-ada", ["acme/beta", "readme", "README.md"], [0.5, 0.5, 0.5, 0.5]),
    userEmbedding(4, "user-bob", ["acme/alpha", "readme", "README.md"], [0, 1, 0, 0]),
    userEmbedding(5, "user-bob", ["bobs/gamma", "readme", "README.md"], [-1, 0, 0, 0]),
  ],
  // Ada saved Grace, then Linus. Bob saved Margaret.
  FollowedUser: [
    { id: "follow-ada-grace", userId: "user-ada", login: "grace", followedAt: CREATED },
    { id: "follow-ada-linus", userId: "user-ada", login: "linus", followedAt: UPDATED },
    { id: "follow-bob-margaret", userId: "user-bob", login: "margaret", followedAt: CREATED },
  ],
  SecurityReport: [
    report("report-old", "user-ada", { score: 100, grade: "healthy", findings: "[]" }),
    // Nobody has reviewed the first two findings. An earlier scan's dismissal was carried to the third.
    report("report-done", "user-ada", {
      // 100, less 20 for a critical finding, 8 for a high one and 3 for a medium one.
      score: 69,
      grade: "critical",
      reviewedScore: 72,
      reviewedGrade: "critical",
      findings: JSON.stringify([
        finding("supply-chain", "critical", "curl piped to shell", 3),
        finding("secrets", "high", "API key", 7),
        {
          ...finding("supply-chain", "medium", "eval of a variable", 9),
          status: "dismissed",
          reviewNote: "Fixed input",
          reviewedAt: "2025-12-01T09:00:00.000Z",
          dismissedFrom: "auto",
          previousReportId: "report-old",
        },
      ]),
    }),
    report("report-running", "user-ada", { status: "running", completedTests: 1 }),
    report("report-bob", "user-bob", {
      score: 92,
      grade: "warning",
      findings: JSON.stringify([finding("secrets", "high", "API key", 7)]),
    }),
  ],
};

/**
 * Every seeded text ID. Golden files show these by name, and number the ones a case creates.
 * A numbered row's ID, such as AIUsage's, is left out: as text it would also match an ID
 * that GitHub sends, such as a notification thread's "2".
 */
export const SEEDED_IDS: ReadonlySet<string> = new Set(
  Object.values(SEED).flatMap((rows) => rows.flatMap(({ id }) => (typeof id === "string" ? [id] : []))),
);
