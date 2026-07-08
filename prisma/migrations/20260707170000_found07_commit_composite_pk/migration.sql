-- FOUND-07: make (repoId, sha) the composite primary key of Commit and propagate
-- repoId + composite FKs into every commit-scoped child table (CommitParent,
-- CommitClassification, CommitLayout, PullRequestCommit). Previously Commit.sha was
-- a global @id, so syncing a fork after its upstream and INSERT OR IGNORE-ing the
-- fork's shared-history commits silently dropped them, and classification/layout/
-- reachability (keyed by sha alone) leaked across repos. SQLite cannot ALTER a PK,
-- so this is a hand-authored table rebuild. The child-table INSERTs backfill repoId
-- by JOINing the (already-rebuilt) Commit row that owns each sha — CommitParent from
-- the CHILD commit, the rest from the commit itself. Applied server-stopped to avoid
-- the dev-server WAL lock (STATE 17-01); reconciled via `prisma migrate resolve`.
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Commit" (
    "sha" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorEmail" TEXT NOT NULL,
    "authorLogin" TEXT,
    "authoredAt" DATETIME NOT NULL,
    "committerName" TEXT NOT NULL,
    "committerEmail" TEXT NOT NULL,
    "committedAt" DATETIME NOT NULL,
    "message" TEXT NOT NULL,
    "messageFull" TEXT,
    "additions" INTEGER,
    "deletions" INTEGER,
    "changedFiles" INTEGER,
    "unreachable" BOOLEAN NOT NULL DEFAULT false,
    "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("repoId", "sha"),
    CONSTRAINT "Commit_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Commit" ("additions", "authorEmail", "authorLogin", "authorName", "authoredAt", "changedFiles", "committedAt", "committerEmail", "committerName", "deletions", "firstSeenAt", "message", "messageFull", "repoId", "sha", "unreachable") SELECT "additions", "authorEmail", "authorLogin", "authorName", "authoredAt", "changedFiles", "committedAt", "committerEmail", "committerName", "deletions", "firstSeenAt", "message", "messageFull", "repoId", "sha", "unreachable" FROM "Commit";
DROP TABLE "Commit";
ALTER TABLE "new_Commit" RENAME TO "Commit";
CREATE INDEX "Commit_repoId_committedAt_idx" ON "Commit"("repoId", "committedAt" DESC);
CREATE INDEX "Commit_repoId_unreachable_idx" ON "Commit"("repoId", "unreachable");
CREATE INDEX "Commit_repoId_authorEmail_idx" ON "Commit"("repoId", "authorEmail");
CREATE TABLE "new_CommitClassification" (
    "repoId" TEXT NOT NULL,
    "commitSha" TEXT NOT NULL,
    "types" TEXT NOT NULL,
    "domains" TEXT NOT NULL,
    "explanation" TEXT,
    "modelUsed" TEXT NOT NULL,
    "classifyingVersion" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'classifying',
    "classifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("repoId", "commitSha"),
    CONSTRAINT "CommitClassification_repoId_commitSha_fkey" FOREIGN KEY ("repoId", "commitSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CommitClassification" ("repoId", "classifiedAt", "classifyingVersion", "commitSha", "domains", "explanation", "modelUsed", "status", "types") SELECT c."repoId", cc."classifiedAt", cc."classifyingVersion", cc."commitSha", cc."domains", cc."explanation", cc."modelUsed", cc."status", cc."types" FROM "CommitClassification" cc JOIN "Commit" c ON c."sha" = cc."commitSha";
DROP TABLE "CommitClassification";
ALTER TABLE "new_CommitClassification" RENAME TO "CommitClassification";
CREATE TABLE "new_CommitLayout" (
    "repoId" TEXT NOT NULL,
    "commitSha" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "laneIdx" INTEGER NOT NULL,
    "layoutVersion" INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY ("repoId", "commitSha"),
    CONSTRAINT "CommitLayout_repoId_commitSha_fkey" FOREIGN KEY ("repoId", "commitSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CommitLayout" ("repoId", "commitSha", "laneIdx", "layoutVersion", "x", "y") SELECT c."repoId", cl."commitSha", cl."laneIdx", cl."layoutVersion", cl."x", cl."y" FROM "CommitLayout" cl JOIN "Commit" c ON c."sha" = cl."commitSha";
DROP TABLE "CommitLayout";
ALTER TABLE "new_CommitLayout" RENAME TO "CommitLayout";
CREATE TABLE "new_CommitParent" (
    "repoId" TEXT NOT NULL,
    "childSha" TEXT NOT NULL,
    "parentSha" TEXT NOT NULL,
    "parentIndex" INTEGER NOT NULL,

    PRIMARY KEY ("repoId", "childSha", "parentSha"),
    CONSTRAINT "CommitParent_repoId_childSha_fkey" FOREIGN KEY ("repoId", "childSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CommitParent_repoId_parentSha_fkey" FOREIGN KEY ("repoId", "parentSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CommitParent" ("repoId", "childSha", "parentIndex", "parentSha") SELECT c."repoId", cp."childSha", cp."parentIndex", cp."parentSha" FROM "CommitParent" cp JOIN "Commit" c ON c."sha" = cp."childSha";
DROP TABLE "CommitParent";
ALTER TABLE "new_CommitParent" RENAME TO "CommitParent";
CREATE INDEX "CommitParent_parentSha_idx" ON "CommitParent"("parentSha");
CREATE INDEX "CommitParent_childSha_parentIndex_idx" ON "CommitParent"("childSha", "parentIndex");
CREATE TABLE "new_PullRequestCommit" (
    "prId" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "commitSha" TEXT NOT NULL,

    PRIMARY KEY ("prId", "commitSha"),
    CONSTRAINT "PullRequestCommit_prId_fkey" FOREIGN KEY ("prId") REFERENCES "PullRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PullRequestCommit_repoId_commitSha_fkey" FOREIGN KEY ("repoId", "commitSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PullRequestCommit" ("prId", "repoId", "commitSha") SELECT prc."prId", c."repoId", prc."commitSha" FROM "PullRequestCommit" prc JOIN "Commit" c ON c."sha" = prc."commitSha";
DROP TABLE "PullRequestCommit";
ALTER TABLE "new_PullRequestCommit" RENAME TO "PullRequestCommit";
CREATE INDEX "PullRequestCommit_commitSha_idx" ON "PullRequestCommit"("commitSha");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
