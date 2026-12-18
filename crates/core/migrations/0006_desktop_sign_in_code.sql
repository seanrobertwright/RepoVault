-- The one-time codes that finish signing in to the desktop app. The browser signs in, and
-- the window exchanges the code for its session cookie, so that no token passes through
-- the UI's scripts. A row holds only the SHA-256 hash of its code, and the sign-in it
-- belongs to. Exchanging a code deletes its row, so it works once.
CREATE TABLE "desktop_sign_in_code" (
    "code_hash" TEXT NOT NULL PRIMARY KEY,
    "login_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires_at" TEXT NOT NULL,
    CONSTRAINT "desktop_sign_in_code_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
