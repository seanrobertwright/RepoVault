-- Each repo has at most one sync that is queued or running. A second request to sync it
-- fails to insert its job, and is answered with the one that runs.
--
-- The Next.js version checked for a running sync in a transaction instead, so a database
-- can hold more than one. A sync that was running when the program stopped can't still
-- be running, so each one is marked as failed first, as starting the program does.
UPDATE "SyncJob"
SET "status" = 'failed',
    "lastError" = 'server restart',
    "completedAt" = strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')
WHERE "status" IN ('queued', 'running');

CREATE UNIQUE INDEX "SyncJob_one_unfinished_per_repo" ON "SyncJob" ("repoId")
WHERE "status" IN ('queued', 'running');
