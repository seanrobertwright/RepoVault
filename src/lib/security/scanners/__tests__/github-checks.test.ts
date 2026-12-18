// @vitest-environment node
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { Octokit } from "octokit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import shared from "../../../../../crates/core/tests/fixtures/github-checks.json";
import type { Finding } from "../../types";
import { scanCodeScanning } from "../code-scanning";
import { scanDependabot } from "../dependabot";
import { scanSbom } from "../sbom";

/** What GitHub answers each check about acme/alpha, which the Rust checks are tested with too. */
interface Case {
  name: string;
  check: string;
  answer: { status: number; json: unknown };
  findings: Finding[];
}

const CHECKS: Record<string, { path: string; scan: typeof scanDependabot }> = {
  dependabot: { path: "/repos/acme/alpha/dependabot/alerts?state=open&per_page=100", scan: scanDependabot },
  "code-scanning": { path: "/repos/acme/alpha/code-scanning/alerts?state=open&per_page=100", scan: scanCodeScanning },
  sbom: { path: "/repos/acme/alpha/dependency-graph/sbom", scan: scanSbom },
};

let answer: Case["answer"] | undefined;
const asked: string[] = [];
let server: Server;
let octokit: Octokit;

beforeAll(async () => {
  server = createServer((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    response.writeHead(answer?.status ?? 500, { "content-type": "application/json" });
    response.end(JSON.stringify(answer?.json ?? {}));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  octokit = new Octokit({ auth: "token", baseUrl: `http://127.0.0.1:${port}` });
});

afterAll(() => new Promise((done) => server.close(done)));

describe.each((shared.cases as Case[]).map((entry) => [entry.name, entry] as const))("%s", (_, entry) => {
  it("gives the recorded findings, after asking GitHub once", async () => {
    answer = entry.answer;
    asked.length = 0;
    const { path, scan } = CHECKS[entry.check];

    const findings = await scan(octokit, "acme", "alpha");

    expect(asked).toEqual([`GET ${path}`]);
    expect(JSON.parse(JSON.stringify(findings))).toEqual(entry.findings);
  });
});
