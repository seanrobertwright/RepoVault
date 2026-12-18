-- The saved repo list and the pages of saved repos read one user's repos, most stars or the
-- latest activity first. These indexes give them in that order, so that a page of the list
-- doesn't sort all of a user's saved repos first.
CREATE INDEX "repo_user_id_stargazers_count_idx" ON "Repo" ("userId", "stargazersCount" DESC);

CREATE INDEX "repo_user_id_last_activity_at_idx" ON "Repo" ("userId", "lastActivityAt" DESC);
