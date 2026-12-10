// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/** Whether a rule matches this path, even if Git already tracks it. */
function ignored(path: string): boolean {
  const { status, stderr } = spawnSync("git", ["check-ignore", "--quiet", "--no-index", path], { encoding: "utf8" });
  if (status !== 0 && status !== 1) throw new Error(stderr);
  return status === 0;
}

describe(".gitignore", () => {
  it.each(["src/app/api/security/reports/new-route.ts", "src/components/reports/new-page.tsx"])(
    "doesn't skip %s",
    (path) => expect(ignored(path)).toBe(false),
  );

  // Not only at the root, because a worktree can be a folder inside the repo.
  it.each(["reports/lint-2026-12-10.md", "worktree/reports/lint-2026-12-10.md"])("skips %s", (path) =>
    expect(ignored(path)).toBe(true),
  );

  it("has no rule that matches a tracked source file", () => {
    const tracked = execFileSync("git", ["ls-files", "--cached", "--ignored", "--exclude-standard"], {
      encoding: "utf8",
    });
    // Folders that start with a dot hold settings and notes of local tools, which some commits include on purpose.
    expect(tracked.split("\n").filter((path) => path !== "" && !path.startsWith("."))).toEqual([]);
  });
});
