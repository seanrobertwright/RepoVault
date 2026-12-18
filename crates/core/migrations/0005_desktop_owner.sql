-- The GitHub account that owns the desktop app: the first one that signed in to it.
-- `singleton` is always 1 and unique, so the table holds one row at most, and two sign-ins
-- at the same time can't both become the owner. The web server never writes to it.
CREATE TABLE "desktop_owner" (
    "singleton" INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK ("singleton" = 1),
    "github_id" TEXT NOT NULL
);
