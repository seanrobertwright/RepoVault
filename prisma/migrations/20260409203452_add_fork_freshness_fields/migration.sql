-- AlterTable
ALTER TABLE "Repo" ADD COLUMN "aheadBy" INTEGER;
ALTER TABLE "Repo" ADD COLUMN "behindBy" INTEGER;
ALTER TABLE "Repo" ADD COLUMN "forkCheckedAt" DATETIME;
ALTER TABLE "Repo" ADD COLUMN "parentFullName" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Collection" (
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
INSERT INTO "new_Collection" ("color", "createdAt", "description", "icon", "id", "name", "updatedAt", "userId") SELECT "color", "createdAt", "description", "icon", "id", "name", "updatedAt", "userId" FROM "Collection";
DROP TABLE "Collection";
ALTER TABLE "new_Collection" RENAME TO "Collection";
CREATE UNIQUE INDEX "Collection_name_userId_key" ON "Collection"("name", "userId");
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
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_UserSettings" ("glowLevel", "id", "lastSyncedAt", "recommendedRepoCount", "scoutMinRepos", "securityDefaultPreset", "securityStalenessDays", "syncInterval", "trendingRepoCount", "updatedAt", "userId") SELECT "glowLevel", "id", "lastSyncedAt", "recommendedRepoCount", "scoutMinRepos", "securityDefaultPreset", "securityStalenessDays", "syncInterval", "trendingRepoCount", "updatedAt", "userId" FROM "UserSettings";
DROP TABLE "UserSettings";
ALTER TABLE "new_UserSettings" RENAME TO "UserSettings";
CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
