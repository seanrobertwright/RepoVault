-- COST-01: dedicated DB-backed single-flight lock for the classifier so the
-- sync auto-trigger and a manual classify cannot double-spend on the same repo.
-- A crashed run's stale lock self-heals within the watchdog window (see
-- src/lib/graph/classifier/lock.ts CLASSIFIER_LOCK_STALE_MS). New table, no
-- existing data, so this is a clean additive CREATE — no RedefineTables rebuild.
CREATE TABLE "ClassifierLock" (
    "repoId" TEXT NOT NULL PRIMARY KEY,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
