// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "@/lib/prisma";

/**
 * Schema shape tests for Phase 16 Plan 01 (DATA-01, DATA-02).
 *
 * These tests verify that the 10 new Prisma models exist in the generated
 * client and that the schema file preserves the Tag / GitTag naming
 * boundary. Full round-trip DB coverage (octopus parentIndex ordering)
 * is exercised statically against the migration SQL since Task 2's
 * prisma-wal test already validates a live runtime connection.
 */

const SCHEMA_PATH = join(process.cwd(), "prisma", "schema.prisma");

describe("Prisma schema additions (DATA-01)", () => {
  it("exposes the 10 new models on the generated Prisma client", () => {
    // Every Prisma model yields a lowercase-first delegate on the client.
    // If a model is missing from the schema or `prisma generate` was not run,
    // these delegates will be undefined.
    expect(prisma.commit).toBeDefined();
    expect(prisma.commitParent).toBeDefined();
    expect(prisma.branch).toBeDefined();
    expect(prisma.gitTag).toBeDefined();
    expect(prisma.pullRequest).toBeDefined();
    expect(prisma.pullRequestCommit).toBeDefined();
    expect(prisma.commitClassification).toBeDefined();
    expect(prisma.commitLayout).toBeDefined();
    expect(prisma.syncState).toBeDefined();
    expect(prisma.syncJob).toBeDefined();
  });

  it("preserves Tag / GitTag separation (no name collision)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");

    // The original user-label Tag model is still present and exactly once.
    const tagMatches = schema.match(/^model Tag \{/gm) ?? [];
    expect(tagMatches.length).toBe(1);

    // The new GitTag model is present and exactly once.
    const gitTagMatches = schema.match(/^model GitTag \{/gm) ?? [];
    expect(gitTagMatches.length).toBe(1);
  });

  it("models CommitParent as an explicit join table with parentIndex (supports octopus merges)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    // Anchor to the CommitParent block so we don't false-match elsewhere.
    const block = schema.match(/model CommitParent \{[\s\S]*?\n\}/);
    expect(block).not.toBeNull();
    expect(block![0]).toMatch(/parentIndex\s+Int/);
    expect(block![0]).toMatch(/childSha/);
    expect(block![0]).toMatch(/parentSha/);
    // FOUND-07: the PK is repo-scoped ((repoId, childSha, parentSha)) so a fork
    // and its upstream keep independent parent edges for shared shas.
    expect(block![0]).toMatch(/@@id\(\[repoId, childSha, parentSha\]\)/);
  });
});

describe("GithubCache pagination + rate-limit columns (FOUND-01)", () => {
  it("adds hasMore/link/rateLimitRemaining/rateLimitReset to GithubCache", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    const block = schema.match(/model GithubCache \{[\s\S]*?\n\}/);
    expect(block).not.toBeNull();
    // The four new fields the SQLite tier persists + rehydrates across restart.
    expect(block![0]).toMatch(/hasMore\s+Boolean\s+@default\(false\)/);
    expect(block![0]).toMatch(/link\s+String\?/);
    expect(block![0]).toMatch(/rateLimitRemaining\s+Int\s+@default\(-1\)/);
    expect(block![0]).toMatch(/rateLimitReset\s+Int\s+@default\(0\)/);
  });
});

describe("Missing hot-path indexes (FOUND-06)", () => {
  it("indexes ChatMessage(sessionId, createdAt)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    const block = schema.match(/model ChatMessage \{[\s\S]*?\n\}/);
    expect(block![0]).toMatch(/@@index\(\[sessionId, createdAt\]\)/);
  });

  it("indexes ChatSession(userId), Comparison(userId), Repo(userId)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    for (const model of ["ChatSession", "Comparison", "Repo"]) {
      const block = schema.match(new RegExp(`model ${model} \\{[\\s\\S]*?\\n\\}`));
      expect(block, `${model} block`).not.toBeNull();
      expect(block![0], `${model} userId index`).toMatch(
        /@@index\(\[userId\]\)/
      );
    }
  });

  it("indexes SecurityReport(userId, createdAt)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    const block = schema.match(/model SecurityReport \{[\s\S]*?\n\}/);
    expect(block![0]).toMatch(/@@index\(\[userId, createdAt\]\)/);
  });
});
