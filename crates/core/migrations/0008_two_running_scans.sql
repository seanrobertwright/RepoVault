-- At most two security scans run at once for each user. A scan that is pending or running
-- counts. The check and the write are one statement, so requests sent together can't both
-- pass it. The message is what the program looks for.
CREATE TRIGGER "SecurityReport_at_most_two_running_insert"
BEFORE INSERT ON "SecurityReport"
WHEN NEW."status" IN ('pending', 'running')
    AND (SELECT count(*) FROM "SecurityReport"
         WHERE "userId" = NEW."userId" AND "status" IN ('pending', 'running')) >= 2
BEGIN
    SELECT RAISE(ABORT, 'at_most_two_running_scans');
END;

CREATE TRIGGER "SecurityReport_at_most_two_running_update"
BEFORE UPDATE OF "status", "userId" ON "SecurityReport"
WHEN NEW."status" IN ('pending', 'running')
    AND (OLD."status" NOT IN ('pending', 'running') OR NEW."userId" <> OLD."userId")
    AND (SELECT count(*) FROM "SecurityReport"
         WHERE "userId" = NEW."userId" AND "status" IN ('pending', 'running')
           AND "id" <> NEW."id") >= 2
BEGIN
    SELECT RAISE(ABORT, 'at_most_two_running_scans');
END;
