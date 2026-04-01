import { readdir, readFile } from "fs/promises";
import { join } from "path";
import { createFinding } from "./base";
import type { Finding } from "../types";

const TEST_ID = "dependency-health";
const TEST_NAME = "Dependency Health";

const LOCKFILES = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Cargo.lock", "uv.lock", "poetry.lock", "go.sum", "Gemfile.lock", "Pipfile.lock"];

export async function scanDependencyHealth(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const entries = await readdir(repoDir);

  // Check for package.json
  const hasPkgJson = entries.includes("package.json");
  if (!hasPkgJson) return findings;

  // Check for lockfile
  const foundLockfiles = LOCKFILES.filter((lf) => entries.includes(lf));
  if (foundLockfiles.length === 0) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "high", "No lockfile found — dependency versions are not locked", {
      remediation: "Run `npm install` to generate package-lock.json. Commit the lockfile to ensure reproducible builds.",
    }));
  } else if (foundLockfiles.length > 1) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
      `Multiple lockfiles found (${foundLockfiles.join(", ")}) — conflicting package managers`, {
        remediation: "Use a single package manager. Remove extra lockfiles to avoid confusion.",
      }));
  }

  // Check package.json for unpinned/git deps
  try {
    const content = await readFile(join(repoDir, "package.json"), "utf-8");
    const pkg = JSON.parse(content);
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

    let unpinnedCount = 0;
    for (const [name, version] of Object.entries(allDeps)) {
      const v = version as string;
      if (v.startsWith("git+") || v.startsWith("github:") || v.includes("github.com")) {
        findings.push(createFinding(TEST_ID, TEST_NAME, "high",
          `Git dependency "${name}": ${v} — mutable source`, {
            file: "package.json",
            remediation: `Pin ${name} to a specific version from a registry instead of a git reference.`,
          }));
      } else if (/^[\^~>]/.test(v)) {
        unpinnedCount++;
      }
    }

    if (unpinnedCount > 0) {
      findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
        `${unpinnedCount} unpinned dependencies found (using ^, ~, or > ranges)`, {
          file: "package.json",
          remediation: "Pin dependencies to exact versions for reproducible builds. Use lockfile for transitive dependency pinning.",
        }));
    } else if (Object.keys(allDeps).length > 0) {
      findings.push(createFinding(TEST_ID, TEST_NAME, "info", "All dependencies are pinned to exact versions"));
    }
  } catch { /* invalid JSON, skip */ }

  return findings;
}
