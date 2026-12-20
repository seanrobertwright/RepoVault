-- Added to the rows in one-user.sql, so that every table of the last Node release has a
-- row: a database that someone has used for everything. The 1.x process that wrote it
-- stopped while a sync and a classification were running.
INSERT INTO "Account" (id, userId, type, provider, providerAccountId, refresh_token, id_token)
VALUES
  ('ada-other', 'ada', 'oauth', 'elsewhere', '5005', 'ada-refresh-token', 'ada-id-token');
INSERT INTO "VerificationToken" (identifier, token, expires) VALUES
  ('ada@example.com', 'ada-verification-token', '2999-01-01T00:00:00.000+00:00');
INSERT INTO "ChatSession" (id, title, userId, createdAt, updatedAt) VALUES
  ('chat1', 'Parsers', 'ada', '2026-01-01T00:00:00.000+00:00', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "ChatMessage" (id, sessionId, role, content, createdAt) VALUES
  ('m1', 'chat1', 'user', 'A Rust parser?', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "Comparison" (id, title, repoIds, userId, createdAt) VALUES
  ('cmp1', 'Engines', '["r1","r2"]', 'ada', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "RecommendationFeedback" (id, userId, repoFullName, feedback, createdAt) VALUES
  ('f1', 'ada', 'acme/alpha', 'up', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "DismissedRepo" (id, userId, repoFullName, createdAt) VALUES
  ('d1', 'ada', 'acme/beta', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "Project" (id, name, userId, createdAt, updatedAt) VALUES
  ('p1', 'Thesis', 'ada', '2026-01-01T00:00:00.000+00:00', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "ProjectRepo" (id, projectId, repoId, status, createdAt, updatedAt) VALUES
  ('pr1', 'p1', 'r1', 'evaluating', '2026-01-01T00:00:00.000+00:00',
   '2026-01-01T00:00:00.000+00:00');
INSERT INTO "FollowedUser" (id, userId, login, followedAt) VALUES
  ('fu1', 'ada', 'grace', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "GithubCache" (url, data, userId, fetchedAt, expiresAt) VALUES
  ('https://api.github.com/repos/ada/private', '{"private":true}', 'ada',
   '2026-01-01T00:00:00.000+00:00', '2999-01-01T00:00:00.000+00:00');
INSERT INTO "SecurityReport" (id, userId, repoName, repoUrl, preset, selectedTests, status,
                              totalTests, score, createdAt, updatedAt) VALUES
  ('sr1', 'ada', 'ada/engine', 'https://github.com/ada/engine', 'quick', '["secrets"]',
   'completed', 1, 100, '2026-01-01T00:00:00.000+00:00', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "Branch" (id, repoId, name, headSha, isDefault, updatedAt) VALUES
  ('b1', 'r1', 'main', 'bbb', true, '2026-01-02T00:00:00.000+00:00');
INSERT INTO "GitTag" (id, repoId, name, targetSha) VALUES ('g1', 'r1', 'v1.0', 'aaa');
INSERT INTO "PullRequest" (id, repoId, number, title, state, baseBranch, headBranch, headSha,
                           url, createdAt, updatedAt) VALUES
  ('pull1', 'r1', 1, 'Second', 'merged', 'main', 'second', 'bbb',
   'https://github.com/ada/engine/pull/1', '2026-01-02T00:00:00.000+00:00',
   '2026-01-02T00:00:00.000+00:00');
INSERT INTO "PullRequestCommit" (prId, repoId, commitSha) VALUES ('pull1', 'r1', 'bbb');
INSERT INTO "CommitClassification" (repoId, commitSha, types, domains, modelUsed, status,
                                    classifiedAt) VALUES
  ('r1', 'aaa', '["feat"]', '["core"]', 'claude-haiku-4-5', 'done',
   '2026-01-01T00:00:00.000+00:00'),
  ('r1', 'bbb', '[]', '[]', 'claude-haiku-4-5', 'classifying', '2026-01-02T00:00:00.000+00:00');
INSERT INTO "ClassifierLock" (repoId, startedAt) VALUES ('r1', '2026-01-02T00:00:00.000+00:00');
INSERT INTO "CommitLayout" (repoId, commitSha, x, y, laneIdx) VALUES
  ('r1', 'aaa', 0, 1, 0),
  ('r1', 'bbb', 0, 0, 0);
INSERT INTO "SyncState" (repoId, lastSyncedTipSha, totalBranches) VALUES ('r1', 'bbb', 1);
INSERT INTO "SyncJob" (id, repoId, kind, status, progress, startedAt, completedAt) VALUES
  ('j1', 'r1', 'full', 'completed', 2, '2026-01-01T00:00:00.000+00:00',
   '2026-01-01T00:00:01.000+00:00'),
  ('j2', 'r2', 'full', 'running', 0, '2026-01-02T00:00:00.000+00:00', NULL);
