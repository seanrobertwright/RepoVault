-- Each version of an AI command-line tool (`claude`, `codex`) that passed RepoVault's
-- checks: it couldn't read a planted file, used none of its own tools, and, for `claude`,
-- answered with the user's own sign-in. A version that isn't here is checked before it
-- answers anyone.
CREATE TABLE "cli_version_check" (
    "program" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "checkedAt" TEXT NOT NULL,
    PRIMARY KEY ("program", "version")
);
