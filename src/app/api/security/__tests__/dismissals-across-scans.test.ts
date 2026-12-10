// @vitest-environment node
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "dismissals-user";
const REPO = "acme/dismissals";
const scanned = vi.hoisted(() => ({ findings: [] as object[] }));

vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "dismissals-user" } }) }));
// What the scans read from outside: a clone of the repo, and the skills in the home folder.
vi.mock("@/lib/security/clone", () => ({
  cloneToQuarantine: async () => "/tmp/not-a-clone",
  cleanupQuarantine: async () => {},
}));
vi.mock("@/lib/security/scanners", () => ({
  getLocalScanner: () => async () => scanned.findings,
  getGitHubScanner: () => null,
}));
vi.mock("@/lib/security/scanners/skill-audit", () => ({ scanSkillAudit: async () => scanned.findings }));
vi.mock("os", async (original) => ({ ...(await original<typeof import("os")>()), homedir: () => "/no/such/home" }));

import { prisma } from "@/lib/prisma";
import { runScanOrchestrator } from "@/lib/security/orchestrator";
import type { Finding } from "@/lib/security/types";
import { PATCH } from "../reports/[id]/findings/[index]/route";
import { POST as scanLocalSkills } from "../scan-local-skills/route";

const removeUser = () => prisma.user.deleteMany({ where: { id: USER } });
beforeEach(async () => {
  await removeUser();
  await prisma.user.create({ data: { id: USER } });
});
afterAll(removeUser);

async function scanRepo(): Promise<string> {
  const { id } = await prisma.securityReport.create({
    data: {
      userId: USER,
      repoName: REPO,
      repoUrl: `https://github.com/${REPO}`,
      preset: "custom",
      selectedTests: '["supply-chain"]',
      totalTests: 1,
    },
  });
  await runScanOrchestrator({
    reportId: id,
    repoUrl: `https://github.com/${REPO}`,
    repoName: REPO,
    isExternal: false,
    selectedTests: ["supply-chain"],
    userId: USER,
  });
  return id;
}

async function scanSkills(): Promise<string> {
  const { id } = (await (await scanLocalSkills()).json()) as { id: string };
  await vi.waitFor(async () => {
    const report = await prisma.securityReport.findUniqueOrThrow({ where: { id } });
    expect(report.status).toBe("completed");
  });
  return id;
}

describe.each([
  ["a repo", scanRepo],
  ["the local skills", scanSkills],
])("the next scan of %s", (_name, scan) => {
  /** Finds the same problem in the same file on each of these lines. */
  async function scanFinding(...lines: number[]): Promise<string> {
    scanned.findings = lines.map((line) => ({
      testId: "supply-chain",
      testName: "Supply Chain Risks",
      severity: "high",
      message: "curl piped to shell in install.sh",
      file: "install.sh",
      line,
    }));
    // The latest report is the one created last, to the millisecond.
    await new Promise((done) => setTimeout(done, 5));
    return scan();
  }

  async function review(id: string, index: number, body: object) {
    const response = await PATCH(
      new NextRequest("http://localhost/", { method: "PATCH", body: JSON.stringify(body) }),
      { params: Promise.resolve({ id, index: String(index) }) },
    );
    expect(response.status).toBe(200);
  }

  const dismiss = (id: string, index: number, reviewNote: string) =>
    review(id, index, { status: "dismissed", reviewNote });
  const reopen = (id: string, index: number) => review(id, index, { status: "open" });

  async function findingsOf(id: string): Promise<Finding[]> {
    const report = await prisma.securityReport.findUniqueOrThrow({ where: { id } });
    return JSON.parse(report.findings!);
  }
  const statusesOf = async (id: string) => (await findingsOf(id)).map(({ status }) => status ?? "open");

  it("dismisses a finding again, also when it moved to another line", async () => {
    const first = await scanFinding(3);
    await dismiss(first, 0, "Our own registry");

    expect(await findingsOf(await scanFinding(4))).toMatchObject([
      { line: 4, status: "dismissed", reviewNote: "Our own registry", dismissedFrom: "auto", previousReportId: first },
    ]);
  });

  it("doesn't dismiss a reopened finding", async () => {
    await dismiss(await scanFinding(3), 0, "Our own registry");
    const second = await scanFinding(3);
    await reopen(second, 0);

    expect(await statusesOf(await scanFinding(3))).toEqual(["open"]);
  });

  it("tells a reopened finding from one like it that is still dismissed", async () => {
    const first = await scanFinding(3, 9);
    await dismiss(first, 0, "Our own registry");
    await dismiss(first, 1, "Only in a comment");
    const second = await scanFinding(3, 9);
    expect((await findingsOf(second)).map(({ reviewNote }) => reviewNote)).toEqual([
      "Our own registry",
      "Only in a comment",
    ]);
    await reopen(second, 0);

    expect(await statusesOf(await scanFinding(3, 9))).toEqual(["open", "dismissed"]);
  });

  it("keeps a reopened finding open in every later scan", async () => {
    const first = await scanFinding(3, 9);
    await dismiss(first, 0, "Our own registry");
    await dismiss(first, 1, "Only in a comment");
    await reopen(first, 0);

    for (let later = 0; later < 3; later++) {
      expect(await statusesOf(await scanFinding(3, 9))).toEqual(["open", "dismissed"]);
    }
  });

  it("dismisses neither of them once they moved, because either could be the reopened one", async () => {
    const first = await scanFinding(3, 9);
    await dismiss(first, 0, "Our own registry");
    await dismiss(first, 1, "Only in a comment");
    await reopen(first, 0);

    // The reopened one is now on the line where the dismissed one was.
    expect(await statusesOf(await scanFinding(9, 15))).toEqual(["open", "open"]);
  });

  it("dismisses every finding like a dismissed one, when none was reopened", async () => {
    const first = await scanFinding(3, 9);
    await dismiss(first, 1, "Only in a comment");

    const dismissed = { status: "dismissed", reviewNote: "Only in a comment", dismissedFrom: "auto" };
    expect(await findingsOf(await scanFinding(4, 10))).toMatchObject([dismissed, dismissed]);
  });
});
