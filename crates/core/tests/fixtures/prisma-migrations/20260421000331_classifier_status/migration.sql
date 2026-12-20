-- AlterTable: add status column to CommitClassification
ALTER TABLE "CommitClassification" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'classifying';

-- AlterTable: add aiDailyCapCents to UserSettings
ALTER TABLE "UserSettings" ADD COLUMN "aiDailyCapCents" INTEGER NOT NULL DEFAULT 500;

-- CreateIndex: speed up rolling-24h AIUsage aggregation
CREATE INDEX "AIUsage_createdAt_idx" ON "AIUsage"("createdAt");
