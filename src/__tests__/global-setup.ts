import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Creates a fresh, fully migrated database in the OS temp folder for this test
 * run. `setup.ts` points DATABASE_URL at it, overriding any value inherited from
 * the shell, so the suite never opens a developer's database.
 */
export default function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), "repovault-test-"));
  const databaseUrl = `file:${join(dir, "test.db").replaceAll("\\", "/")}`;

  execFileSync(
    process.execPath,
    [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: "pipe" },
  );

  project.provide("databaseUrl", databaseUrl);

  return () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      // Windows can hold the file open briefly after the workers exit. A leftover
      // temp folder must not fail a green run.
      console.warn(`Could not remove the test database folder ${dir}:`, error);
    }
  };
}
