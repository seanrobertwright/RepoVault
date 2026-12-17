-- Who may sign in. `entry` is a numeric GitHub ID, or a GitHub login in lower case.
-- `github_id` is the account that the entry lets in: the ID itself, or for a login the
-- account that first signed in with it, so that renaming an account neither gains nor
-- loses access. A login nobody has signed in with yet has none. An empty table lets
-- everyone in, which the web server allows only when it listens on loopback.
CREATE TABLE "allowlist_entry" (
    "entry" TEXT NOT NULL PRIMARY KEY,
    "github_id" TEXT
);

CREATE INDEX "allowlist_entry_github_id_idx" ON "allowlist_entry" ("github_id");
