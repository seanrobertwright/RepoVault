import { type Client, createClient } from "@libsql/client";
import { E2E_DATABASE_URL } from "./database";

/** A client for the end-to-end database, for seeding and cleaning it up. */
export function createE2EClient(): Client {
  return createClient({ url: E2E_DATABASE_URL });
}

/** A time in the form the server writes. */
export const now = () => new Date().toISOString().replace("Z", "+00:00");

/** A repo that a user saved, with commits laid out one per row and their classifications. */
export interface GraphRepo {
  id: string;
  githubId: number;
  owner: string;
  name: string;
  userId: string;
  /** Newest first. Each commit is the parent of the one before it. */
  commits: string[];
  /** Classifications by commit. */
  classified?: Record<string, { types: string[]; domains: string[]; explanation: string }>;
}

/** Saves the repo with its commit graph, replacing an earlier copy. */
export async function seedGraphRepo(client: Client, repo: GraphRepo): Promise<void> {
  await removeRepo(client, repo.id);
  const fullName = `${repo.owner}/${repo.name}`;
  const time = now();
  const statements = [
    {
      sql: `INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [repo.id, repo.githubId, fullName, repo.name, repo.owner, `https://github.com/${fullName}`, repo.userId, time],
    },
    ...repo.commits.flatMap((sha, row) => [
      {
        sql: `INSERT INTO "Commit" (repoId, sha, authorName, authorEmail, authoredAt, committerName,
                                    committerEmail, committedAt, message)
              VALUES (?, ?, 'E2E Author', 'e2e@test.local', ?, 'E2E Committer', 'e2e@test.local', ?, ?)`,
        args: [repo.id, sha, time, time, `seed ${sha.slice(0, 7)}`],
      },
      {
        sql: "INSERT INTO CommitLayout (repoId, commitSha, x, y, laneIdx, layoutVersion) VALUES (?, ?, 0, ?, 0, 1)",
        args: [repo.id, sha, row],
      },
    ]),
    ...repo.commits.slice(1).map((parent, index) => ({
      sql: "INSERT INTO CommitParent (repoId, childSha, parentSha, parentIndex) VALUES (?, ?, ?, 0)",
      args: [repo.id, repo.commits[index], parent],
    })),
    ...Object.entries(repo.classified ?? {}).map(([sha, { types, domains, explanation }]) => ({
      sql: `INSERT INTO CommitClassification (repoId, commitSha, types, domains, explanation, modelUsed, status)
            VALUES (?, ?, ?, ?, ?, 'e2e', 'classified')`,
      args: [repo.id, sha, JSON.stringify(types), JSON.stringify(domains), explanation],
    })),
  ];
  await client.batch(statements, "write");
}

/** Deletes the repo and its commit graph. */
export async function removeRepo(client: Client, repoId: string): Promise<void> {
  await client.batch(
    ["CommitClassification", "CommitParent", "CommitLayout", "Commit", "Repo"].map((table) => ({
      sql: `DELETE FROM "${table}" WHERE ${table === "Repo" ? "id" : "repoId"} = ?`,
      args: [repoId],
    })),
    "write",
  );
}
