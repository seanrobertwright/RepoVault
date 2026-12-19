-- The provider that answers in Scout chat, when the user chose one that answers only
-- there, such as Antigravity. Empty for the user's main provider, which answers
-- everything else.
ALTER TABLE "ai_settings" ADD COLUMN "chat_provider" TEXT NOT NULL DEFAULT '';
