import { readFile } from "fs/promises";
import { join, relative, basename } from "path";
import { createFinding, walkFiles, readTextFile } from "./base";
import type { Finding } from "../types";

const TEST_ID = "executables";
const TEST_NAME = "Executables & Hooks";

const DANGEROUS_HOOKS = ["postinstall", "preinstall", "prebuild", "postbuild", "prepare"];

export async function scanExecutables(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const files = await walkFiles(repoDir);

  for (const filePath of files) {
    const relPath = relative(repoDir, filePath);
    const name = basename(filePath);

    // Check package.json for lifecycle hooks
    if (name === "package.json") {
      try {
        const content = await readFile(filePath, "utf-8");
        const pkg = JSON.parse(content);
        const scripts = pkg.scripts || {};
        for (const hook of DANGEROUS_HOOKS) {
          if (scripts[hook]) {
            const lineNum = content.split("\n").findIndex((l: string) => l.includes(`"${hook}"`)) + 1;
            findings.push(createFinding(TEST_ID, TEST_NAME, "high",
              `Lifecycle hook "${hook}" found in ${relPath}: ${scripts[hook]}`, {
                file: relPath,
                line: lineNum || undefined,
                remediation: `Review the "${hook}" script. Lifecycle hooks execute automatically during npm install and can run arbitrary code.`,
              }));
          }
        }
      } catch { /* invalid JSON, skip */ }
    }

    // Check for binary executables (ELF or PE headers)
    if (!name.includes(".")) {
      try {
        const buf = Buffer.alloc(4);
        const fh = await import("fs/promises").then((m) => m.open(filePath, "r"));
        await fh.read(buf, 0, 4, 0);
        await fh.close();
        const isELF = buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
        const isPE = buf[0] === 0x4d && buf[1] === 0x5a;
        if (isELF || isPE) {
          findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
            `Binary executable found: ${relPath}`, {
              file: relPath,
              remediation: "Review why a compiled binary is committed. Consider building from source instead.",
            }));
        }
      } catch { /* can't read, skip */ }
    }
  }

  return findings;
}
