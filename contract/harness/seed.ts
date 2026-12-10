import type { Seed } from "./database";

/**
 * The database every case starts from. Two users who each have their own repos,
 * collections and tags. One of Ada's collections also holds a repo of Bob's.
 * Signing in is a separate step, so there are no sessions here.
 */
const CREATED = "2026-01-01T09:00:00.000+00:00";
const UPDATED = "2026-01-02T09:00:00.000+00:00";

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
    // The latest activity was in the repo that was added second.
    repo("repo-alpha", 1001, "acme", "alpha", "user-ada", CREATED),
    repo("repo-beta", 1002, "acme", "beta", "user-ada", UPDATED),
    { ...repo("repo-bob", 1003, "bobs", "gamma", "user-bob", UPDATED), notes: "Only for Bob", source: "fork" },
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
      updatedAt: UPDATED,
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
};

/** Every seeded ID. Golden files show these by name, and number the ones a case creates. */
export const SEEDED_IDS: ReadonlySet<string> = new Set(
  Object.values(SEED).flatMap((rows) => rows.map((row) => String(row.id))),
);
