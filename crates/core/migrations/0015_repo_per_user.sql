-- A saved repo is unique for each user and GitHub repo, so that two users can save the
-- same repo, each with their own notes, tags and collections. Until now a GitHub repo
-- could be saved once on the whole instance, and a second user's import changed the
-- first user's entry. Every existing row keeps its owner: no two rows had the same GitHub
-- ID, so none can share a user and a GitHub ID.
--
-- An import or save inserts and lets this index decide between a new entry and the
-- user's existing one, so two at once can't save the same repo twice.
DROP INDEX "Repo_githubId_key";

CREATE UNIQUE INDEX "Repo_userId_githubId_key" ON "Repo" ("userId", "githubId");
