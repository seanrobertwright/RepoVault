-- A web database imported into the desktop app, until its GitHub account signs in and
-- becomes the owner. Only that account may sign in while the row exists. `singleton` is
-- always 1 and unique, so the table holds one row at most. The web server never writes
-- to it.
CREATE TABLE "desktop_import" (
    "singleton" INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK ("singleton" = 1),
    -- The numeric ID of the imported user's linked GitHub account.
    "github_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "imported_at" TEXT NOT NULL,
    CONSTRAINT "desktop_import_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
