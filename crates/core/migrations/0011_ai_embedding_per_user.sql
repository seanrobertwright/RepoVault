-- Each user's embeddings for AI search. Until now nobody owned one, so a search showed
-- everyone's, and two users couldn't both have one for the same repo's content. The old
-- table stays until the TypeScript code is gone (#75).
CREATE TABLE "ai_embedding" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" TEXT NOT NULL,
    "repo_full_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "content_id" TEXT NOT NULL,
    -- 32-bit floating-point numbers, least significant byte first, as the Next.js
    -- version wrote them.
    "embedding" BLOB NOT NULL,
    "model" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,
    CONSTRAINT "ai_embedding_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ai_embedding_user_id_repo_full_name_content_type_content_id_key"
    ON "ai_embedding" ("user_id", "repo_full_name", "content_type", "content_id");

-- The old embeddings belong to a sole user. With several, nothing shows whose they were,
-- so they are dropped: they can be made again. Times are written in the one form.
INSERT INTO "ai_embedding"
    ("id", "user_id", "repo_full_name", "content_type", "content_id", "embedding", "model",
     "created_at")
SELECT
    "Embedding"."id", "User"."id", "repoFullName", "contentType", "contentId", "embedding",
    "model", strftime('%Y-%m-%dT%H:%M:%f+00:00', "Embedding"."createdAt")
FROM "Embedding" CROSS JOIN "User"
WHERE (SELECT count(*) FROM "User") = 1;
