import { mkdtemp, rm, stat, readdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const MAX_CLONE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB

// Only allow cloning public https git hosts. Rejects shell metacharacters,
// ssh/git/file schemes, and credential-embedding userinfo. repoUrl reaches here
// from an authenticated request body, so this is the trust boundary for the clone.
function assertSafeRepoUrl(repoUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(repoUrl);
  } catch {
    throw new Error(`Invalid repository URL: ${repoUrl}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Only https:// repository URLs are allowed (got ${parsed.protocol})`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Repository URL must not embed credentials");
  }
  const allowedHosts = new Set(["github.com", "www.github.com", "gitlab.com", "bitbucket.org"]);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(`Repository host not allowed: ${parsed.hostname}`);
  }
  return parsed;
}

export async function cloneToQuarantine(repoUrl: string): Promise<string> {
  const safeUrl = assertSafeRepoUrl(repoUrl);

  // Pre-flight: verify git is installed
  try {
    await execFileAsync("git", ["--version"]);
  } catch {
    throw new Error("git: not found — install git in the container (apt-get install -y git)");
  }

  const dir = await mkdtemp(join(tmpdir(), "reposcan-"));

  try {
    // execFile (no shell) — arguments are passed as an argv array, so repoUrl
    // cannot break out into shell command substitution even if validation missed something.
    await execFileAsync(
      "git",
      ["clone", "--depth", "1", "--config", "core.hooksPath=/dev/null", safeUrl.href, join(dir, "repo")],
      { timeout: 120_000 }
    );

    const repoDir = join(dir, "repo");
    const size = await getDirectorySize(repoDir);
    if (size > MAX_CLONE_SIZE_BYTES) {
      await rm(dir, { recursive: true, force: true });
      throw new Error(`Clone exceeds maximum size of 500MB (actual: ${Math.round(size / 1024 / 1024)}MB)`);
    }

    return repoDir;
  } catch (err) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export async function cleanupQuarantine(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true });
}

async function getDirectorySize(dir: string): Promise<number> {
  let totalSize = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      totalSize += await getDirectorySize(fullPath);
    } else {
      const info = await stat(fullPath);
      totalSize += info.size;
    }
  }
  return totalSize;
}
