-- The Antigravity (`agy`) session of each of a user's chats, so that the next message
-- after `agy` stopped, or after the app restarted, reopens it instead of starting again.
CREATE TABLE "agy_session" (
    "user_id" TEXT NOT NULL,
    "chat_id" TEXT NOT NULL,
    -- `agy`'s own ID for the session.
    "session_id" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,
    PRIMARY KEY ("user_id", "chat_id"),
    CONSTRAINT "agy_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "agy_session_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "ChatSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
