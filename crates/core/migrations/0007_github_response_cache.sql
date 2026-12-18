-- GitHub's answers, kept for the user whose token asked. The same address can show one
-- user a private repo and another nothing, so an answer is only ever given to its user.
-- The Next.js routes still use their own table, GithubCache, until they are gone (#75).
CREATE TABLE "github_response_cache" (
    "user_id" TEXT NOT NULL REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "url" TEXT NOT NULL,
    "etag" TEXT,
    "data" TEXT NOT NULL,
    "fetched_at" TEXT NOT NULL,
    "expires_at" TEXT NOT NULL,
    "has_more" BOOLEAN NOT NULL DEFAULT false,
    "link" TEXT,
    "rate_limit_remaining" INTEGER NOT NULL DEFAULT -1,
    "rate_limit_reset" INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY ("user_id", "url")
);

CREATE INDEX "github_response_cache_user_id_expires_at_idx" ON "github_response_cache" ("user_id", "expires_at");
