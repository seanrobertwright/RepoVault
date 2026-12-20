// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve("contract/coverage.mjs");
const KINDS = ["success", "signed-out", "other-user", "bad-input"];

describe("contract coverage", () => {
  let root: string;

  const write = (file: string, content: unknown) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), typeof content === "string" ? content : JSON.stringify(content));
  };
  const cover = (handler: string, kinds = KINDS) =>
    kinds.forEach((kind) => write(`contract/golden/${handler.replace(/\W+/g, "-")}/${kind}.json`, { handler, kind }));
  const run = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, "--root", root, ...args], {
      encoding: "utf8",
    });
    return { status, output: stdout + stderr };
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "repovault-coverage-"));
    write("contract/rust-handlers.json", ["GET /api/tags", "POST /api/repos/{repo_id}/tags"]);
    cover("GET /api/tags");
    cover("POST /api/repos/{repo_id}/tags");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("passes when every handler is live in Rust with every kind of case, and lists them", () => {
    const { status, output } = run();
    expect(status).toBe(0);
    expect(output).toContain("Live in Rust (2)");
    expect(output).toContain("Live in TypeScript (0)");
    expect(output).toContain("  POST /api/repos/{repo_id}/tags");
  });

  it("matches cases recorded under other parameter names", () => {
    rmSync(join(root, "contract/golden"), { recursive: true });
    cover("GET /api/tags");
    cover("POST /api/repos/[id]/tags");
    expect(run()).toMatchObject({ status: 0 });
  });

  it("fails on a handler with no cases", () => {
    write("contract/rust-handlers.json", ["GET /api/tags", "POST /api/repos/{repo_id}/tags", "GET /api/new"]);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain("needs cases: GET /api/new");
  });

  it("names the kinds of case that a handler still needs", () => {
    write("contract/rust-handlers.json", ["GET /api/tags", "POST /api/repos/{repo_id}/tags", "GET /api/repos"]);
    cover("GET /api/repos", ["success", "bad-input"]);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain("GET /api/repos: signed-out, other-user");
  });

  it("fails on a case for a handler that does not exist", () => {
    cover("GET /api/gone");
    expect(run()).toMatchObject({ status: 1, output: expect.stringContaining("GET /api/gone") });
  });

  it("fails on any TypeScript route handler, however it is exported", () => {
    write("src/app/api/a/[id]/route.ts", "export const PATCH = wrap(async () => {});");
    write("src/app/api/b/[...rest]/route.ts", "export const { GET, POST } = handlers;");
    write("src/app/api/(group)/c/route.ts", "const remove = 1; export { remove as DELETE };");
    write("src/app/api/d/route.ts", "// export function GET() {}\nexport const dynamic = 'force-dynamic';");
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain("Live in TypeScript (4)");
    expect(output.match(/^ {2}[A-Z]+ \/api\/.*$/gm)).toEqual(
      expect.arrayContaining([
        "  DELETE /api/c",
        "  GET /api/b/[...rest]",
        "  PATCH /api/a/[id]",
        "  POST /api/b/[...rest]",
      ]),
    );
  });
});
