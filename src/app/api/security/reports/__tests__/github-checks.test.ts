// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupUser, ensureReady } from "@/__tests__/helpers/db";
import { prisma } from "@/lib/prisma";

// The scan runs against the real Auth.js session, orchestrator, scanners and
// database, so the session has only what a real one has. Replaced here are the
// headers Next.js gives a running handler, the GitHub API and the git clone.
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

vi.mock("@/lib/security/clone", () => ({
  cloneToQuarantine: async () => {
    const dir = await mkdtemp(join(tmpdir(), "repovault-scan-test-"));
    await writeFile(join(dir, "LICENSE"), "MIT License");
    return dir;
  },
  cleanupQuarantine: (dir: string) => rm(dir, { recursive: true, force: true }),
}));

const GITHUB_CHECKS = ["dependabot", "code-scanning", "sbom"];
const GITHUB_ANSWERS: Record<string, unknown> = {
  "/repos/octo/hello/dependabot/alerts": [
    {
      security_vulnerability: { severity: "low", package: { name: "left-pad", ecosystem: "npm" } },
      security_advisory: { summary: "Slow padding", description: "Update it" },
    },
  ],
  "/repos/octo/hello/code-scanning/alerts": [],
  "/repos/octo/hello/dependency-graph/sbom": {
    sbom: {
      packages: [
        { externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/left-pad@1.0.0" }] },
      ],
    },
  },
};

let userIds: string[] = [];
let githubRequests: { path: string; authorization: string | null }[] = [];

/** Signs a user in and returns their ID. `token` is what GitHub gave them, if anything. */
async function signIn(token: string | null) {
  const user = await prisma.user.create({ data: { name: "Scan owner" } });
  userIds.push(user.id);
  if (token) {
    await prisma.account.create({
      data: {
        userId: user.id,
        type: "oauth",
        provider: "github",
        providerAccountId: user.id,
        access_token: token,
      },
    });
  }
  await prisma.session.create({
    data: {
      sessionToken: `${user.id}-session`,
      userId: user.id,
      expires: new Date(Date.now() + 60_000),
    },
  });
  incoming.headers = new Headers({
    host: "localhost:6809",
    "x-forwarded-proto": "http",
    cookie: `authjs.session-token=${user.id}-session`,
  });
  return user.id;
}

/**
 * Starts a scan of octo/hello and waits for it to end. Returns the answer to the
 * request and the saved report.
 */
async function scan(selectedTests: string[], isExternal = false) {
  const { POST } = await import("../route");
  const response = await POST(
    new NextRequest("http://localhost:6809/api/security/reports", {
      method: "POST",
      headers: incoming.headers,
      body: JSON.stringify({
        repoName: "octo/hello",
        repoUrl: "https://github.com/octo/hello",
        isExternal,
        selectedTests,
      }),
    }),
  );
  expect(response.status).toBe(201);
  const answer: { id: string } = await response.json();
  const report = await vi.waitFor(
    async () => {
      const saved = await prisma.securityReport.findUniqueOrThrow({ where: { id: answer.id } });
      expect(saved.status).toBe("completed");
      return saved;
    },
    { timeout: 10_000, interval: 50 },
  );
  return { answer, report };
}

function messages(report: { findings: string | null }) {
  const findings: { testId: string; message: string }[] = JSON.parse(report.findings ?? "[]");
  return Object.fromEntries(findings.map(({ testId, message }) => [testId, message]));
}

describe("GitHub checks in a scan started with POST /api/security/reports", () => {
  beforeEach(async () => {
    userIds = [];
    githubRequests = [];
    vi.resetModules();
    vi.stubEnv("AUTH_SECRET", "test-auth-secret");
    vi.stubEnv("AUTH_URL", undefined);
    vi.stubEnv("NEXTAUTH_URL", undefined);
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const { origin, pathname } = new URL(input);
      const answer = origin === "https://api.github.com" ? GITHUB_ANSWERS[pathname] : undefined;
      if (!answer) throw new Error(`Unexpected request to ${input}`);
      githubRequests.push({
        path: pathname,
        authorization: new Headers(init?.headers).get("authorization"),
      });
      return Response.json(answer);
    });
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation(() => {});
    }
    await ensureReady();
  });

  afterEach(async () => {
    for (const id of userIds) await cleanupUser(id);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("asks GitHub with the stored token of the user who started the scan", async () => {
    await signIn("gho_someone_else");
    await signIn("gho_scan_owner");

    const { report } = await scan(GITHUB_CHECKS);

    expect(githubRequests).toEqual(
      Object.keys(GITHUB_ANSWERS).map((path) => ({
        path,
        authorization: "token gho_scan_owner",
      })),
    );
    expect(messages(report)).toEqual({
      dependabot: "Slow padding in left-pad",
      sbom: "1 dependencies found (npm: 1)",
    });
    expect(report).toMatchObject({ testsPassed: 3, testsFailed: 0 });
  });

  it("keeps the token out of the answer, the report, the logs and the session", async () => {
    await signIn("gho_scan_owner");

    const { answer, report } = await scan(GITHUB_CHECKS);

    expect(answer).toEqual({ id: report.id });
    expect(JSON.stringify(report)).not.toContain("gho_scan_owner");
    const logged = [console.log, console.warn, console.error].flatMap(
      (write) => vi.mocked(write).mock.calls,
    );
    expect(JSON.stringify(logged)).toContain("scan_test_done");
    expect(JSON.stringify(logged)).not.toContain("gho_scan_owner");
    const { GET } = await import("@/app/api/auth/[...nextauth]/route");
    const session = await GET(
      new NextRequest("http://localhost:6809/api/auth/session", { headers: incoming.headers }),
    );
    const { user, ...rest } = await session.json();
    expect(Object.keys(user).sort()).toEqual(["email", "id", "image", "name"]);
    expect(Object.keys(rest)).toEqual(["expires"]);
  });

  it("runs the other checks when the user has no stored token", async () => {
    await signIn(null);

    const { report } = await scan(["license", ...GITHUB_CHECKS]);

    const skipped = "GitHub API scan requires authenticated access — results may be incomplete";
    expect(messages(report)).toEqual({
      license: "MIT license detected in LICENSE",
      dependabot: skipped,
      "code-scanning": skipped,
      sbom: skipped,
    });
    expect(report).toMatchObject({ testsPassed: 1, testsFailed: 3 });
    expect(githubRequests).toEqual([]);
  });

  it("skips the GitHub checks for an external repo", async () => {
    await signIn("gho_scan_owner");

    const { report } = await scan(["license", ...GITHUB_CHECKS], true);

    const skipped = "GitHub API scan skipped for external repository";
    expect(messages(report)).toEqual({
      license: "MIT license detected in LICENSE",
      dependabot: skipped,
      "code-scanning": skipped,
      sbom: skipped,
    });
    expect(report).toMatchObject({ testsPassed: 1, testsFailed: 3 });
    expect(githubRequests).toEqual([]);
  });
});
