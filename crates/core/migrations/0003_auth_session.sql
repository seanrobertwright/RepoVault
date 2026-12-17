-- The sessions of people signed in with GitHub. A row holds only the SHA-256 hash of its
-- token, so a copy of the database can't be used to sign in. The TypeScript handlers read
-- this table too, so that one cookie works on both backends.
CREATE TABLE "auth_session" (
    "token_hash" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "expires_at" TEXT NOT NULL,
    "last_seen_at" TEXT NOT NULL,
    CONSTRAINT "auth_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "auth_session_user_id_idx" ON "auth_session" ("user_id");
