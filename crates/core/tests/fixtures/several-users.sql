-- Added to the rows in one-user.sql. As in every real database, the GitHub ID is only in
-- the linked account.
INSERT INTO "User" (id, name, email) VALUES
  ('grace', 'Grace', 'grace@example.com'),
  ('linked-elsewhere', 'Linus', NULL),
  ('not-linked', NULL, NULL);
INSERT INTO "Account" (id, userId, type, provider, providerAccountId) VALUES
  ('grace-other', 'grace', 'oauth', 'elsewhere', '3003'),
  ('grace-github', 'grace', 'oauth', 'github', '2002'),
  ('linus-other', 'linked-elsewhere', 'oauth', 'elsewhere', '4004');
INSERT INTO "Repo" (id, githubId, fullName, name, owner, url, userId, updatedAt) VALUES
  ('r3', 43, 'grace/compiler', 'compiler', 'grace', 'https://github.com/grace/compiler',
   'grace', '2026-01-03 00:00:00');
INSERT INTO "Tag" (id, name, userId) VALUES ('t2', 'maths', 'grace');
INSERT INTO "RepoTag" (id, repoId, tagId) VALUES ('rt2', 'r3', 't2');
