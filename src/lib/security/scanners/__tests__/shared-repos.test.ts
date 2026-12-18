// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join, sep } from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import shared from "../../../../../crates/core/tests/fixtures/scan-repos.json";
import type { Finding } from "../../types";
import { scanDependencyHealth } from "../dependency-health";
import { scanLicense } from "../license";
import { scanSecrets } from "../secrets";

/** The repos in the file that the Rust scanners are tested with too. */
type Part = string | { repeat: string; times: number };
interface Repo {
  name: string;
  files: Record<string, string | Part[]>;
  findings: Record<string, Finding[]>;
}

const SCANNERS: Record<string, (dir: string) => Promise<Finding[]>> = {
  secrets: scanSecrets,
  license: scanLicense,
  "dependency-health": scanDependencyHealth,
};

const content = (file: string | Part[]): string =>
  typeof file === "string"
    ? file
    : file.map((part) => (typeof part === "string" ? part : part.repeat.repeat(part.times))).join("");

/** Paths as Linux writes them, where Next.js ran. */
const withSlashes = (text: string) => text.split(sep).join("/");

/** The same finding whatever the order of its fields. */
const canonical = (finding: Finding) =>
  JSON.stringify(Object.entries(finding).sort(([a], [b]) => (a < b ? -1 : 1)));

/** The findings in an order that doesn't depend on the order files are listed in. */
const sorted = (findings: Finding[]) =>
  findings
    .map((finding) => ({
      ...finding,
      message: withSlashes(finding.message),
      ...(finding.file !== undefined && { file: withSlashes(finding.file) }),
    }))
    .sort((a, b) => (canonical(a) < canonical(b) ? -1 : 1));

describe.each((shared.repos as unknown as Repo[]).map((repo) => [repo.name, repo] as const))("%s", (_, repo) => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "shared-repo-"));
    for (const [path, file] of Object.entries(repo.files)) {
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await writeFile(join(dir, path), content(file));
    }
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  it.each(Object.keys(SCANNERS))("gives the recorded findings of %s", async (testId) => {
    expect(sorted(await SCANNERS[testId](dir))).toEqual(sorted(repo.findings[testId]));
  });
});
