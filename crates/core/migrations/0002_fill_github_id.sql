-- Auth.js never filled "User"."githubId", so take it from the GitHub account each user
-- signs in with. If there are several, take the first one linked. An ID that another
-- user already has is left out, because the column is unique.
UPDATE "User"
SET "githubId" = (
    SELECT "providerAccountId"
    FROM "Account"
    WHERE "Account"."userId" = "User"."id"
      AND "Account"."provider" = 'github'
      AND "Account"."providerAccountId" NOT IN (
          SELECT "githubId" FROM "User" WHERE "githubId" IS NOT NULL
      )
    ORDER BY "Account"."rowid"
    LIMIT 1
)
WHERE "githubId" IS NULL;
