/**
 * Batched persistence helpers for the sync worker (SYNC-02, SYNC-03).
 *
 * persistCommits writes Commit + CommitParent rows in chunks of 500 inside a
 * single `prisma.$transaction(async tx => ...)` per chunk using SQLite's
 * `INSERT OR IGNORE` (via $executeRawUnsafe) for idempotent re-inserts.
 * We use raw SQL instead of `createMany({skipDuplicates})` because the
 * `@prisma/adapter-libsql` driver does NOT support the skipDuplicates flag
 * on SQLite at the time of Plan 16-02 landing (observed: `Unknown argument
 * 'skipDuplicates'`). The (repoId, sha) Commit PK and (repoId, childSha,
 * parentSha) CommitParent PK make `INSERT OR IGNORE` semantically equivalent
 * to what skipDuplicates:true would have done — re-seeing a commit within the
 * SAME repo is a no-op, while a fork that shares history with an already-synced
 * upstream keeps its own (repoId, sha) rows instead of being silently dropped
 * (FOUND-07).
 *
 * persistBranches / persistGitTags use DELETE + INSERT instead (per repo) —
 * branch head SHAs and tag targets MOVE, so skipDuplicates would leave stale
 * references behind (Pitfall 5).
 *
 * Uses the interactive form of $transaction for batched writes because we
 * emit raw SQL; array-form $transaction cannot mix PrismaPromise ops with
 * $executeRawUnsafe strings. The single-flight lock in lock.ts also uses
 * the interactive form for its own reason (Pitfall 9).
 */
import { prisma } from "@/lib/prisma";
import type { GitHubCommit, GitHubBranch, GitHubTag } from "@/lib/graph/types";

const BATCH = 500;

/**
 * Tag strings in a way raw SQL is safe — we control all input (either from
 * our own code or from GitHub's REST response post-JSON-parse), but single
 * quotes in commit messages are real and must be escaped.
 */
function sqlQuote(s: string): string {
  return "'" + s.replace(/'/g, "''") + "'";
}
function sqlQuoteOrNull(s: string | null | undefined): string {
  return s == null ? "NULL" : sqlQuote(s);
}
function sqlNumOrNull(n: number | null | undefined): string {
  return n == null ? "NULL" : String(n);
}
function sqlDate(d: Date): string {
  return sqlQuote(d.toISOString());
}

export function commitToRow(repoId: string, c: GitHubCommit) {
  const firstLine = c.commit.message.split("\n")[0].slice(0, 300);
  return {
    sha: c.sha,
    repoId,
    authorName: c.commit.author.name,
    authorEmail: c.commit.author.email,
    authorLogin: c.author?.login ?? null,
    authoredAt: new Date(c.commit.author.date),
    committerName: c.commit.committer.name,
    committerEmail: c.commit.committer.email,
    committedAt: new Date(c.commit.committer.date),
    message: firstLine,
    messageFull: c.commit.message,
    additions: c.stats?.additions ?? null,
    deletions: c.stats?.deletions ?? null,
    changedFiles: c.files?.length ?? null,
  };
}

export function commitParentRows(repoId: string, c: GitHubCommit) {
  return c.parents.map((p, idx) => ({
    repoId,
    childSha: c.sha,
    parentSha: p.sha,
    parentIndex: idx,
  }));
}

type CommitRow = ReturnType<typeof commitToRow>;
type CommitParentRow = ReturnType<typeof commitParentRows>[number];

function buildCommitInsert(rows: CommitRow[]): string {
  const values = rows
    .map(
      (r) =>
        "(" +
        [
          sqlQuote(r.sha),
          sqlQuote(r.repoId),
          sqlQuote(r.authorName),
          sqlQuote(r.authorEmail),
          sqlQuoteOrNull(r.authorLogin),
          sqlDate(r.authoredAt),
          sqlQuote(r.committerName),
          sqlQuote(r.committerEmail),
          sqlDate(r.committedAt),
          sqlQuote(r.message),
          sqlQuoteOrNull(r.messageFull),
          sqlNumOrNull(r.additions),
          sqlNumOrNull(r.deletions),
          sqlNumOrNull(r.changedFiles),
          // unreachable default false, firstSeenAt default CURRENT_TIMESTAMP
          "0",
          "CURRENT_TIMESTAMP",
        ].join(",") +
        ")"
    )
    .join(",");

  return (
    "INSERT OR IGNORE INTO \"Commit\" (" +
    '"sha","repoId","authorName","authorEmail","authorLogin","authoredAt",' +
    '"committerName","committerEmail","committedAt","message","messageFull",' +
    '"additions","deletions","changedFiles","unreachable","firstSeenAt"' +
    ") VALUES " +
    values
  );
}

function buildCommitParentInsert(rows: CommitParentRow[]): string {
  const values = rows
    .map(
      (r) =>
        "(" +
        [
          sqlQuote(r.repoId),
          sqlQuote(r.childSha),
          sqlQuote(r.parentSha),
          String(r.parentIndex),
        ].join(",") +
        ")"
    )
    .join(",");
  return (
    'INSERT OR IGNORE INTO "CommitParent" ("repoId","childSha","parentSha","parentIndex") VALUES ' +
    values
  );
}

/**
 * Batched insert of Commit + CommitParent rows, 500 commits per transaction,
 * with per-batch progress updates on the SyncJob row.
 *
 * Uses raw `INSERT OR IGNORE` SQL (SQLite) because the libsql adapter does
 * not support Prisma's `createMany({skipDuplicates: true})` at the time of
 * Plan 16-02. (Pitfall 5 variant — discovered during test execution.)
 */
export async function persistCommits(args: {
  repoId: string;
  commits: GitHubCommit[];
  jobId: string;
}): Promise<number> {
  let persisted = 0;
  for (let i = 0; i < args.commits.length; i += BATCH) {
    const slice = args.commits.slice(i, i + BATCH);
    const commitRows = slice.map((c) => commitToRow(args.repoId, c));
    const parentRows = slice.flatMap((c) => commitParentRows(args.repoId, c));

    await prisma.$transaction(async (tx) => {
      if (commitRows.length > 0) {
        await tx.$executeRawUnsafe(buildCommitInsert(commitRows));
      }
      if (parentRows.length > 0) {
        await tx.$executeRawUnsafe(buildCommitParentInsert(parentRows));
      }
    });

    await prisma.syncJob.update({
      where: { id: args.jobId },
      data: { progress: { increment: slice.length } },
    });

    persisted += slice.length;
  }
  return persisted;
}

/**
 * DELETE + INSERT refresh of Branch rows for a repo (Pitfall 5 — heads move).
 * The orchestrator (Plan 16-04) flips `isDefault` on the row whose name
 * matches probeRepo()'s defaultBranch after this returns.
 */
export async function persistBranches(args: {
  repoId: string;
  branches: GitHubBranch[];
}): Promise<void> {
  await prisma.$transaction([
    prisma.branch.deleteMany({ where: { repoId: args.repoId } }),
    prisma.branch.createMany({
      data: args.branches.map((b) => ({
        repoId: args.repoId,
        name: b.name,
        headSha: b.commit.sha,
        isProtected: b.protected,
        isDefault: false,
      })),
    }),
  ]);
}

/**
 * DELETE + INSERT refresh of GitTag rows for a repo (Pitfall 5).
 * Annotated-tag metadata (taggedAt, message) is populated by Plan 16-03's
 * GraphQL enrichment pass; this plan sets only the minimal target.
 */
export async function persistGitTags(args: {
  repoId: string;
  tags: GitHubTag[];
}): Promise<void> {
  await prisma.$transaction([
    prisma.gitTag.deleteMany({ where: { repoId: args.repoId } }),
    prisma.gitTag.createMany({
      data: args.tags.map((t) => ({
        repoId: args.repoId,
        name: t.name,
        targetSha: t.commit.sha,
      })),
    }),
  ]);
}
