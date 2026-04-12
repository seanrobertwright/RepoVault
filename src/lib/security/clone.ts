import { mkdtemp, rm, stat, readdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { execSync } from "child_process";

const MAX_CLONE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB

export async function cloneToQuarantine(repoUrl: string): Promise<string> {
  // Pre-flight: verify git is installed
  try {
    execSync("which git", { stdio: "pipe" });
  } catch {
    throw new Error("git: not found — install git in the container (apt-get install -y git)");
  }

  const dir = await mkdtemp(join(tmpdir(), "reposcan-"));

  try {
    execSync(
      `git clone --depth 1 --config core.hooksPath=/dev/null "${repoUrl}" "${join(dir, "repo")}"`,
      { timeout: 120_000, stdio: "pipe" }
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
