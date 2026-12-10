-- Made by scripts/gen-adoption-fixtures.mjs from `prisma migrate deploy`.

CREATE TABLE "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
);

CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,
    CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" DATETIME NOT NULL,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT,
    "email" TEXT,
    "emailVerified" DATETIME,
    "image" TEXT,
    "githubId" TEXT
);

CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" DATETIME NOT NULL
);

CREATE TABLE "Repo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "githubId" INTEGER NOT NULL,
    "fullName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT NOT NULL,
    "homepage" TEXT,
    "language" TEXT,
    "stargazersCount" INTEGER NOT NULL DEFAULT 0,
    "forksCount" INTEGER NOT NULL DEFAULT 0,
    "openIssuesCount" INTEGER NOT NULL DEFAULT 0,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "isFork" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'star',
    "lastActivityAt" DATETIME,
    "latestRelease" TEXT,
    "latestReleaseAt" DATETIME,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL, "thumbnailUrl" TEXT, "topics" TEXT, "aheadBy" INTEGER, "behindBy" INTEGER, "forkCheckedAt" DATETIME, "parentFullName" TEXT,
    CONSTRAINT "Repo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Tag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#ff00ff',
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "RepoTag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "repoId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    CONSTRAINT "RepoTag_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RepoTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "RepoCollection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "repoId" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    CONSTRAINT "RepoCollection_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RepoCollection_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId");

CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

CREATE UNIQUE INDEX "Repo_githubId_key" ON "Repo"("githubId");

CREATE UNIQUE INDEX "Tag_name_userId_key" ON "Tag"("name", "userId");

CREATE UNIQUE INDEX "RepoTag_repoId_tagId_key" ON "RepoTag"("repoId", "tagId");

CREATE UNIQUE INDEX "RepoCollection_repoId_collectionId_key" ON "RepoCollection"("repoId", "collectionId");

CREATE TABLE "ChatSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL DEFAULT 'New Chat',
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ChatSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "repoResults" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ChatSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Comparison" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL DEFAULT 'Untitled Comparison',
    "repoIds" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Comparison_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AISettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "provider" TEXT NOT NULL DEFAULT 'none',
    "apiKey" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "endpointUrl" TEXT NOT NULL DEFAULT '',
    "features" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "AIUsage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "costEstimate" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "RecommendationFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "repoFullName" TEXT NOT NULL,
    "feedback" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecommendationFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "DismissedRepo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "repoFullName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DismissedRepo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ProjectRepo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProjectRepo_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProjectRepo_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "FollowedUser" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "followedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FollowedUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "GithubCache" (
    "url" TEXT NOT NULL PRIMARY KEY,
    "etag" TEXT,
    "data" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fetchedAt" DATETIME NOT NULL,
    "expiresAt" DATETIME NOT NULL
, "hasMore" BOOLEAN NOT NULL DEFAULT false, "link" TEXT, "rateLimitRemaining" INTEGER NOT NULL DEFAULT -1, "rateLimitReset" INTEGER NOT NULL DEFAULT 0);

CREATE TABLE "SecurityReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "repoName" TEXT NOT NULL,
    "repoUrl" TEXT NOT NULL,
    "isExternal" BOOLEAN NOT NULL DEFAULT false,
    "commitSha" TEXT,
    "preset" TEXT NOT NULL,
    "selectedTests" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "completedTests" INTEGER NOT NULL DEFAULT 0,
    "totalTests" INTEGER NOT NULL,
    "score" INTEGER,
    "grade" TEXT,
    "recommendation" TEXT,
    "recommendationReason" TEXT,
    "topConcern" TEXT,
    "severityCounts" TEXT,
    "testsPassed" INTEGER,
    "testsFailed" INTEGER,
    "duration" INTEGER,
    "findings" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL, "reviewNotes" TEXT, "reviewedAt" DATETIME, "reviewedGrade" TEXT, "reviewedScore" INTEGER,
    CONSTRAINT "SecurityReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Embedding" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "repoFullName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "embedding" BLOB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "RecommendationFeedback_userId_repoFullName_key" ON "RecommendationFeedback"("userId", "repoFullName");

CREATE UNIQUE INDEX "DismissedRepo_userId_repoFullName_key" ON "DismissedRepo"("userId", "repoFullName");

CREATE UNIQUE INDEX "Project_name_userId_key" ON "Project"("name", "userId");

CREATE UNIQUE INDEX "ProjectRepo_projectId_repoId_key" ON "ProjectRepo"("projectId", "repoId");

CREATE INDEX "FollowedUser_userId_idx" ON "FollowedUser"("userId");

CREATE UNIQUE INDEX "FollowedUser_userId_login_key" ON "FollowedUser"("userId", "login");

CREATE INDEX "GithubCache_expiresAt_idx" ON "GithubCache"("expiresAt");

CREATE INDEX "GithubCache_userId_idx" ON "GithubCache"("userId");

CREATE INDEX "Embedding_repoFullName_contentType_idx" ON "Embedding"("repoFullName", "contentType");

CREATE UNIQUE INDEX "Embedding_repoFullName_contentType_contentId_key" ON "Embedding"("repoFullName", "contentType", "contentId");

CREATE TABLE "Collection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "color" TEXT NOT NULL DEFAULT '#00ffff',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Collection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Collection_name_userId_key" ON "Collection"("name", "userId");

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

CREATE TABLE "SyncState" (
    "repoId" TEXT NOT NULL PRIMARY KEY,
    "lastSyncedTipSha" TEXT,
    "lastIncrementalAt" DATETIME,
    "lastFullSyncAt" DATETIME,
    "commitCountHint" INTEGER,
    "totalBranches" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SyncState_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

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

CREATE TABLE "UserSettings" (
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
    "updatedAt" DATETIME NOT NULL, "aiDailyCapCents" INTEGER NOT NULL DEFAULT 500,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");

CREATE INDEX "Branch_repoId_idx" ON "Branch"("repoId");

CREATE UNIQUE INDEX "Branch_repoId_name_key" ON "Branch"("repoId", "name");

CREATE INDEX "GitTag_repoId_idx" ON "GitTag"("repoId");

CREATE UNIQUE INDEX "GitTag_repoId_name_key" ON "GitTag"("repoId", "name");

CREATE INDEX "PullRequest_repoId_state_idx" ON "PullRequest"("repoId", "state");

CREATE INDEX "PullRequest_headSha_idx" ON "PullRequest"("headSha");

CREATE UNIQUE INDEX "PullRequest_repoId_number_key" ON "PullRequest"("repoId", "number");

CREATE INDEX "SyncState_lastIncrementalAt_idx" ON "SyncState"("lastIncrementalAt");

CREATE INDEX "SyncJob_repoId_status_idx" ON "SyncJob"("repoId", "status");

CREATE INDEX "SyncJob_status_startedAt_idx" ON "SyncJob"("status", "startedAt");

CREATE INDEX "AIUsage_createdAt_idx" ON "AIUsage"("createdAt");

CREATE INDEX "ChatMessage_sessionId_createdAt_idx" ON "ChatMessage"("sessionId", "createdAt");

CREATE INDEX "ChatSession_userId_idx" ON "ChatSession"("userId");

CREATE INDEX "Comparison_userId_idx" ON "Comparison"("userId");

CREATE INDEX "Repo_userId_idx" ON "Repo"("userId");

CREATE INDEX "SecurityReport_userId_createdAt_idx" ON "SecurityReport"("userId", "createdAt");

CREATE TABLE "ClassifierLock" (
    "repoId" TEXT NOT NULL PRIMARY KEY,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Commit" (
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

CREATE INDEX "Commit_repoId_committedAt_idx" ON "Commit"("repoId", "committedAt" DESC);

CREATE INDEX "Commit_repoId_unreachable_idx" ON "Commit"("repoId", "unreachable");

CREATE INDEX "Commit_repoId_authorEmail_idx" ON "Commit"("repoId", "authorEmail");

CREATE TABLE "CommitClassification" (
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

CREATE TABLE "CommitLayout" (
    "repoId" TEXT NOT NULL,
    "commitSha" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "laneIdx" INTEGER NOT NULL,
    "layoutVersion" INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY ("repoId", "commitSha"),
    CONSTRAINT "CommitLayout_repoId_commitSha_fkey" FOREIGN KEY ("repoId", "commitSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "CommitParent" (
    "repoId" TEXT NOT NULL,
    "childSha" TEXT NOT NULL,
    "parentSha" TEXT NOT NULL,
    "parentIndex" INTEGER NOT NULL,

    PRIMARY KEY ("repoId", "childSha", "parentSha"),
    CONSTRAINT "CommitParent_repoId_childSha_fkey" FOREIGN KEY ("repoId", "childSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CommitParent_repoId_parentSha_fkey" FOREIGN KEY ("repoId", "parentSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "CommitParent_parentSha_idx" ON "CommitParent"("parentSha");

CREATE INDEX "CommitParent_childSha_parentIndex_idx" ON "CommitParent"("childSha", "parentIndex");

CREATE TABLE "PullRequestCommit" (
    "prId" TEXT NOT NULL,
    "repoId" TEXT NOT NULL,
    "commitSha" TEXT NOT NULL,

    PRIMARY KEY ("prId", "commitSha"),
    CONSTRAINT "PullRequestCommit_prId_fkey" FOREIGN KEY ("prId") REFERENCES "PullRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PullRequestCommit_repoId_commitSha_fkey" FOREIGN KEY ("repoId", "commitSha") REFERENCES "Commit" ("repoId", "sha") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "PullRequestCommit_commitSha_idx" ON "PullRequestCommit"("commitSha");

INSERT INTO "_prisma_migrations" VALUES ('fceb081d-809a-467f-be36-57bdd149bd32', '4a5dc98e4ff359ff42aa99c709f8738cd9abd99c15cfae2b78ced3ebccbe0b6d', 1796933883905, '20260223191417_init', NULL, NULL, 1796933883612, 1);

INSERT INTO "_prisma_migrations" VALUES ('13d3f039-0087-415b-a6c5-ac0866ff7c6a', '1582eae05b04c94f6bf7f152942ed658551097f51fed8c25205bd9ff8fc7b660', 1796933884699, '20260314215100_add_chat_comparison_thumbnail', NULL, NULL, 1796933884024, 1);

INSERT INTO "_prisma_migrations" VALUES ('af4dd7b2-a88a-47a1-9268-538e058102a1', '956a2b2b208da48c32bd1af4990cbf7965c552346eb33b5f5f49dfd7a6df717f', 1796933885148, '20260320000000_add_ai_settings_and_usage', NULL, NULL, 1796933884816, 1);

INSERT INTO "_prisma_migrations" VALUES ('eda4d47a-b673-4183-aa62-0c87f2100e73', '629e227f8a6b2a7c4706d23ceb81ee1c22a040355e24c319aeb2f63931684f53', 1796933885172, '20260331000000_add_repo_topics', NULL, NULL, 1796933885154, 1);

INSERT INTO "_prisma_migrations" VALUES ('1c5bd831-fd41-4357-b9ab-1a587e4e5093', '35f06bb1e3776d189df27a44e8137271c6219c18a767d873823f1872db6027e3', 1796933885314, '20260401013256_add_security_reports', NULL, NULL, 1796933885177, 1);

INSERT INTO "_prisma_migrations" VALUES ('f843fe91-4cbc-400f-9464-3a0fbbe0efb2', '3557da77edd1aa113b98cd5c8c19c6469e1c058fb37b35709272f08477d83c80', 1796933885409, '20260409203452_add_fork_freshness_fields', NULL, NULL, 1796933885320, 1);

INSERT INTO "_prisma_migrations" VALUES ('5d85323b-3a35-4f2d-8a36-4287dbb406d3', 'c33c028c39509bc18036afc69e86d4cb0b4129aed42fade981cecc8909e242a7', 1796933885427, '20260412000000_add_collection_sort_order', NULL, NULL, 1796933885415, 1);

INSERT INTO "_prisma_migrations" VALUES ('8abcc8b8-2302-4c04-9426-d26902d8104e', '9649138a1237c95e2ea784f9091f6eaceabf3c50411040fbf671282db700aa52', 1796933885469, '20260412141659_add_review_fields_to_security_report', NULL, NULL, 1796933885433, 1);

INSERT INTO "_prisma_migrations" VALUES ('165f2ba7-570b-41d8-8e33-13689c471fc4', '885865f2e0f86e4125fee8a2488648dbcbfbafd2c85a86d7a12fe480e55f0f95', 1796933885675, '20260421000330_add_graph_foundation', NULL, NULL, 1796933885475, 1);

INSERT INTO "_prisma_migrations" VALUES ('c1616497-495f-4a67-b74c-a23ae2938de1', 'ef0c0bc2418f2d45951aea7272b68e7775d00971cdf1afc3e1fd5a8a6e09c23e', 1796933885711, '20260421000331_classifier_status', NULL, NULL, 1796933885681, 1);

INSERT INTO "_prisma_migrations" VALUES ('bd5a5355-3a6b-4994-b995-75d2aef1fb4d', 'c33076ae6f366239e0b711e4ae0791efe29cec0052bddca001eb44a10c2b64ff', 1796933885790, '20260707154734_found01_06_cache_pagination_and_indexes', NULL, NULL, 1796933885717, 1);

INSERT INTO "_prisma_migrations" VALUES ('4f881c23-5637-404f-bd77-a2e54416fc81', '286921d923cc5e75bec03f906e59f6814e621fc030c6d69f00dcbbacdc837383', 1796933885814, '20260707160000_cost01_classifier_lock', NULL, NULL, 1796933885796, 1);

INSERT INTO "_prisma_migrations" VALUES ('cf566dd7-85f3-40e0-b6f5-220bd1aa04ef', 'd97f8edf5d815de59d2af3667abe79f8d98e10cff5bea9f8302cc5c154ad9fe9', 1796933885975, '20260707170000_found07_commit_composite_pk', NULL, NULL, 1796933885820, 1);
