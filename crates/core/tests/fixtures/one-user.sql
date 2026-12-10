-- The rows of someone who uses RepoVault alone. As in every real database, the GitHub ID
-- is only in the linked account.
INSERT INTO "User" (id, name, email, image) VALUES
  ('ada', 'Ada', 'ada@example.com', 'https://example.com/ada.png');
INSERT INTO "Account" (id, userId, type, provider, providerAccountId, access_token, scope) VALUES
  ('ada-github', 'ada', 'oauth', 'github', '1001', 'ada-token', 'read:user,repo');
INSERT INTO "Session" (id, sessionToken, userId, expires) VALUES
  ('s1', 'ada-session', 'ada', '2999-01-01T00:00:00.000+00:00');
INSERT INTO "Repo" (id, githubId, fullName, name, owner, url, notes, topics, userId, updatedAt) VALUES
  ('r1', 42, 'ada/engine', 'engine', 'ada', 'https://github.com/ada/engine',
   'why I saved it: it''s "good" – ✓', '["maths"]', 'ada', '2026-01-01T00:00:00.000+00:00'),
  ('r2', 9007199254740991, 'ada/notes', 'notes', 'ada', 'https://github.com/ada/notes',
   NULL, NULL, 'ada', '2026-01-02T00:00:00.000+00:00');
INSERT INTO "Tag" (id, name, userId) VALUES ('t1', 'maths', 'ada');
INSERT INTO "RepoTag" (id, repoId, tagId) VALUES ('rt1', 'r1', 't1');
INSERT INTO "Collection" (id, name, userId, updatedAt) VALUES
  ('c1', 'Favourites', 'ada', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "RepoCollection" (id, repoId, collectionId) VALUES ('rc1', 'r1', 'c1');
INSERT INTO "UserSettings" (id, userId, updatedAt) VALUES
  ('us1', 'ada', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "AISettings" (provider, apiKey, updatedAt) VALUES
  ('openai', 'encrypted-key', '2026-01-01T00:00:00.000+00:00');
INSERT INTO "AIUsage" (id, feature, provider, model, inputTokens, outputTokens, costEstimate) VALUES
  (7, 'chat', 'openai', 'a-model', 10, 20, 0.1);
INSERT INTO "Embedding" (repoFullName, contentType, contentId, embedding, model) VALUES
  ('ada/engine', 'readme', '1', x'00ff7f80', 'a-model');
INSERT INTO "Commit" (sha, repoId, authorName, authorEmail, authoredAt, committerName,
                      committerEmail, committedAt, message) VALUES
  ('aaa', 'r1', 'Ada', 'ada@example.com', '2026-01-01T00:00:00.000+00:00', 'Ada',
   'ada@example.com', '2026-01-01T00:00:00.000+00:00', 'first'),
  ('bbb', 'r1', 'Ada', 'ada@example.com', '2026-01-02T00:00:00.000+00:00', 'Ada',
   'ada@example.com', '2026-01-02T00:00:00.000+00:00', 'second');
INSERT INTO "CommitParent" (repoId, childSha, parentSha, parentIndex) VALUES
  ('r1', 'bbb', 'aaa', 0);
