-- CreateTable
CREATE TABLE "Commit" (
    "sha" TEXT NOT NULL PRIMARY KEY,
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
    CONSTRAINT "Commit_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CommitParent" (
    "childSha" TEXT NOT NULL,
    "parentSha" TEXT NOT NULL,
    "parentIndex" INTEGER NOT NULL,

    PRIMARY KEY ("childSha", "parentSha"),
    CONSTRAINT "CommitParent_childSha_fkey" FOREIGN KEY ("childSha") REFERENCES "Commit" ("sha") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CommitParent_parentSha_fkey" FOREIGN KEY ("parentSha") REFERENCES "Commit" ("sha") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "repoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "headSha" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isProtected" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Branch_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GitTag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "repoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "targetSha" TEXT NOT NULL,
    "isAnnotated" BOOLEAN NOT NULL DEFAULT false,
    "taggedAt" DATETIME,
    "message" TEXT,
    CONSTRAINT "GitTag_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PullRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "repoId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "authorLogin" TEXT,
    "baseBranch" TEXT NOT NULL,
    "headBranch" TEXT NOT NULL,
    "headSha" TEXT NOT NULL,
    "mergeCommitSha" TEXT,
    "url" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    "closedAt" DATETIME,
    "mergedAt" DATETIME,
    CONSTRAINT "PullRequest_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PullRequestCommit" (
    "prId" TEXT NOT NULL,
    "commitSha" TEXT NOT NULL,

    PRIMARY KEY ("prId", "commitSha"),
    CONSTRAINT "PullRequestCommit_prId_fkey" FOREIGN KEY ("prId") REFERENCES "PullRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PullRequestCommit_commitSha_fkey" FOREIGN KEY ("commitSha") REFERENCES "Commit" ("sha") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CommitClassification" (
    "commitSha" TEXT NOT NULL PRIMARY KEY,
    "types" TEXT NOT NULL,
    "domains" TEXT NOT NULL,
    "explanation" TEXT,
    "modelUsed" TEXT NOT NULL,
    "classifyingVersion" INTEGER NOT NULL DEFAULT 1,
    "classifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommitClassification_commitSha_fkey" FOREIGN KEY ("commitSha") REFERENCES "Commit" ("sha") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CommitLayout" (
    "commitSha" TEXT NOT NULL PRIMARY KEY,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "laneIdx" INTEGER NOT NULL,
    "layoutVersion" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "CommitLayout_commitSha_fkey" FOREIGN KEY ("commitSha") REFERENCES "Commit" ("sha") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncState" (
    "repoId" TEXT NOT NULL PRIMARY KEY,
    "lastSyncedTipSha" TEXT,
    "lastIncrementalAt" DATETIME,
    "lastFullSyncAt" DATETIME,
    "commitCountHint" INTEGER,
    "totalBranches" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SyncState_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "repoId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER,
    "lastCursor" TEXT,
    "lastError" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "SyncJob_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_UserSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "syncInterval" INTEGER NOT NULL DEFAULT 86400000,
    "glowLevel" TEXT NOT NULL DEFAULT 'medium',
    "trendingRepoCount" INTEGER NOT NULL DEFAULT 10,
    "recommendedRepoCount" INTEGER NOT NULL DEFAULT 10,
    "scoutMinRepos" INTEGER NOT NULL DEFAULT 5,
    "lastSyncedAt" DATETIME,
    "securityStalenessDays" INTEGER NOT NULL DEFAULT 30,
    "securityDefaultPreset" TEXT NOT NULL DEFAULT 'full',
    "forkStalenessThreshold" INTEGER NOT NULL DEFAULT 10,
    "enableAiExplanations" BOOLEAN NOT NULL DEFAULT false,
    "graphStalenessMs" INTEGER NOT NULL DEFAULT 300000,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_UserSettings" ("forkStalenessThreshold", "glowLevel", "id", "lastSyncedAt", "recommendedRepoCount", "scoutMinRepos", "securityDefaultPreset", "securityStalenessDays", "syncInterval", "trendingRepoCount", "updatedAt", "userId") SELECT "forkStalenessThreshold", "glowLevel", "id", "lastSyncedAt", "recommendedRepoCount", "scoutMinRepos", "securityDefaultPreset", "securityStalenessDays", "syncInterval", "trendingRepoCount", "updatedAt", "userId" FROM "UserSettings";
DROP TABLE "UserSettings";
ALTER TABLE "new_UserSettings" RENAME TO "UserSettings";
CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Commit_repoId_committedAt_idx" ON "Commit"("repoId", "committedAt" DESC);

-- CreateIndex
CREATE INDEX "Commit_repoId_unreachable_idx" ON "Commit"("repoId", "unreachable");

-- CreateIndex
CREATE INDEX "Commit_repoId_authorEmail_idx" ON "Commit"("repoId", "authorEmail");

-- CreateIndex
CREATE INDEX "CommitParent_parentSha_idx" ON "CommitParent"("parentSha");

-- CreateIndex
CREATE INDEX "CommitParent_childSha_parentIndex_idx" ON "CommitParent"("childSha", "parentIndex");

-- CreateIndex
CREATE INDEX "Branch_repoId_idx" ON "Branch"("repoId");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_repoId_name_key" ON "Branch"("repoId", "name");

-- CreateIndex
CREATE INDEX "GitTag_repoId_idx" ON "GitTag"("repoId");

-- CreateIndex
CREATE UNIQUE INDEX "GitTag_repoId_name_key" ON "GitTag"("repoId", "name");

-- CreateIndex
CREATE INDEX "PullRequest_repoId_state_idx" ON "PullRequest"("repoId", "state");

-- CreateIndex
CREATE INDEX "PullRequest_headSha_idx" ON "PullRequest"("headSha");

-- CreateIndex
CREATE UNIQUE INDEX "PullRequest_repoId_number_key" ON "PullRequest"("repoId", "number");

-- CreateIndex
CREATE INDEX "PullRequestCommit_commitSha_idx" ON "PullRequestCommit"("commitSha");

-- CreateIndex
CREATE INDEX "SyncState_lastIncrementalAt_idx" ON "SyncState"("lastIncrementalAt");

-- CreateIndex
CREATE INDEX "SyncJob_repoId_status_idx" ON "SyncJob"("repoId", "status");

-- CreateIndex
CREATE INDEX "SyncJob_status_startedAt_idx" ON "SyncJob"("status", "startedAt");
