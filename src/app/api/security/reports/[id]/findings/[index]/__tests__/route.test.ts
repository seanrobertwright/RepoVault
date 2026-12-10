// @vitest-environment node
import { NextRequest } from "next/server";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "review-user" } }) }));

import { prisma } from "@/lib/prisma";
import type { Finding } from "@/lib/security/types";
import { PATCH } from "../route";

// The contract suite covers everything else about this route. Over HTTP, Next.js rarely
// lets two requests overlap between reading and saving the report. Here they always do.

const removeUser = () => prisma.user.deleteMany({ where: { id: "review-user" } });

beforeEach(async () => {
  await removeUser();
  const findings: Finding[] = [
    { testId: "supply-chain", testName: "Supply chain", severity: "critical", message: "curl piped to shell" },
    { testId: "secrets", testName: "Secrets", severity: "high", message: "API key" },
  ];
  await prisma.user.create({
    data: {
      id: "review-user",
      securityReports: {
        create: {
          id: "review-report",
          repoName: "acme/alpha",
          repoUrl: "https://github.com/acme/alpha",
          preset: "full",
          selectedTests: "[]",
          status: "completed",
          totalTests: 2,
          findings: JSON.stringify(findings),
        },
      },
    },
  });
});
afterAll(removeUser);

const review = (index: number, reviewNote: string) =>
  PATCH(
    new NextRequest(`http://localhost/api/security/reports/review-report/findings/${index}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "dismissed", reviewNote }),
    }),
    { params: Promise.resolve({ id: "review-report", index: String(index) }) },
  );

it("keeps two simultaneous changes to different findings of one report", async () => {
  const responses = await Promise.all([review(0, "Our own registry"), review(1, "A test key")]);
  expect(responses.map(({ status }) => status)).toEqual([200, 200]);

  const report = await prisma.securityReport.findUniqueOrThrow({ where: { id: "review-report" } });
  expect(JSON.parse(report.findings!)).toMatchObject([
    { status: "dismissed", reviewNote: "Our own registry" },
    { status: "dismissed", reviewNote: "A test key" },
  ]);
  // The score belongs to the same state as the findings.
  expect(report).toMatchObject({ reviewedScore: 100, reviewedGrade: "healthy" });
});
