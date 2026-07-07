-- FOUND-01: additive pagination + rate-limit columns on GithubCache so the
-- SQLite cache tier rehydrates real hasMore/link/rate-limit values across a
-- process restart instead of hardcoded sentinels. All defaulted/nullable, so
-- existing rows need no backfill.
ALTER TABLE "GithubCache" ADD COLUMN "hasMore" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GithubCache" ADD COLUMN "link" TEXT;
ALTER TABLE "GithubCache" ADD COLUMN "rateLimitRemaining" INTEGER NOT NULL DEFAULT -1;
ALTER TABLE "GithubCache" ADD COLUMN "rateLimitReset" INTEGER NOT NULL DEFAULT 0;

-- FOUND-06: five missing indexes for hot user-scoped / session-scoped queries.
CREATE INDEX "ChatMessage_sessionId_createdAt_idx" ON "ChatMessage"("sessionId", "createdAt");
CREATE INDEX "ChatSession_userId_idx" ON "ChatSession"("userId");
CREATE INDEX "Comparison_userId_idx" ON "Comparison"("userId");
CREATE INDEX "Repo_userId_idx" ON "Repo"("userId");
CREATE INDEX "SecurityReport_userId_createdAt_idx" ON "SecurityReport"("userId", "createdAt");
