-- The tables that only the Next.js version used, now that every route is in Rust:
--
-- - The Auth.js sessions and email sign-in tokens. Sessions are in `auth_session`, so
--   everyone signs in once more after the upgrade.
-- - The AI settings, usage and embeddings that everyone shared. Earlier migrations moved
--   their rows to each user's `ai_settings`, `ai_usage` and `ai_embedding`, or left them
--   behind when nothing showed whose they were.
-- - The GitHub response cache, which wasn't kept for each user. It's only a cache, so its
--   rows aren't moved: `github_response_cache` fills again.
DROP TABLE "Session";
DROP TABLE "VerificationToken";
DROP TABLE "AISettings";
DROP TABLE "AIUsage";
DROP TABLE "Embedding";
DROP TABLE "GithubCache";
