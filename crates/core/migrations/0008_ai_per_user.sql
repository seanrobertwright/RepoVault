-- Each user's AI settings and usage. Until now one row of settings, with one API key, was
-- shared by everyone, and nobody owned a row of usage, so everyone's spend counted
-- against each person's daily limit. The old tables stay until the TypeScript code that
-- reads them is gone.
CREATE TABLE "ai_settings" (
    "user_id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL DEFAULT 'none',
    "model" TEXT NOT NULL DEFAULT '',
    -- Encrypted. Empty when there is none.
    "api_key" TEXT NOT NULL DEFAULT '',
    "endpoint_url" TEXT NOT NULL DEFAULT '',
    -- A JSON object of feature names and whether each is on.
    "features" TEXT NOT NULL DEFAULT '{}',
    -- 1 while a user moved from the Gemini CLI provider hasn't saved a key.
    "moved_from_gemini_cli" INTEGER NOT NULL DEFAULT 0 CHECK ("moved_from_gemini_cli" IN (0, 1)),
    "updated_at" TEXT NOT NULL,
    CONSTRAINT "ai_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ai_usage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    -- NULL for a call made before usage had owners, which counts for nobody.
    "user_id" TEXT,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    -- In US dollars.
    "cost_estimate" REAL NOT NULL,
    "created_at" TEXT NOT NULL,
    CONSTRAINT "ai_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ai_usage_user_id_created_at_idx" ON "ai_usage" ("user_id", "created_at");

-- Every user gets the old choice of provider, model, address and features. Only a sole
-- user gets the old key too, because nothing shows whose it was. People on the Gemini
-- CLI provider move to Gemini with an API key, which they have yet to enter.
INSERT INTO "ai_settings"
    ("user_id", "provider", "model", "api_key", "endpoint_url", "features",
     "moved_from_gemini_cli", "updated_at")
SELECT
    "User"."id",
    CASE "AISettings"."provider" WHEN 'gemini-cli' THEN 'gemini' ELSE "AISettings"."provider" END,
    "AISettings"."model",
    CASE
        WHEN (SELECT count(*) FROM "User") = 1 AND "AISettings"."provider" <> 'gemini-cli'
        THEN "AISettings"."apiKey"
        ELSE ''
    END,
    "AISettings"."endpointUrl",
    "AISettings"."features",
    "AISettings"."provider" = 'gemini-cli',
    strftime('%Y-%m-%dT%H:%M:%f+00:00', "AISettings"."updatedAt")
FROM "AISettings" CROSS JOIN "User"
WHERE "AISettings"."id" = 1;

-- The old usage belongs to a sole user, and to nobody when there are several. Times are
-- written in the one form, so that they compare as text.
INSERT INTO "ai_usage"
    ("id", "user_id", "feature", "provider", "model", "input_tokens", "output_tokens",
     "cost_estimate", "created_at")
SELECT
    "id",
    CASE WHEN (SELECT count(*) FROM "User") = 1 THEN (SELECT "id" FROM "User") END,
    "feature", "provider", "model", "inputTokens", "outputTokens", "costEstimate",
    strftime('%Y-%m-%dT%H:%M:%f+00:00', "createdAt")
FROM "AIUsage";
