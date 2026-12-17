// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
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
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=", ...args], {
      cwd: root,
      stdio: "pipe",
    });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "repovault-coverage-"));
    write("backends.json", {
      routes: [
        { prefix: "/api/repos/", backend: "rust" },
        { prefix: "/api/", backend: "next" },
      ],
    });
    write("contract/rust-handlers.json", []);
    write("contract/not-covered.json", []);
    write("src/app/api/tags/route.ts", "export async function GET() {}\nfunction POST() {}");
    cover("GET /api/tags");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("passes when every handler has every kind of case", () => {
    expect(run()).toMatchObject({ status: 0 });
  });

  it("lists handlers with no cases, however they are exported", () => {
    write("src/app/api/a/[id]/route.ts", "export const PATCH = wrap(async () => {});");
    write("src/app/api/b/[...rest]/route.ts", "export const { GET, POST } = handlers;");
    write("src/app/api/(group)/c/route.ts", "const remove = 1; export { remove as DELETE };");
    write("src/app/api/d/route.ts", "// export function GET() {}\nexport const dynamic = 'force-dynamic';");
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output.match(/^ {2}[A-Z]+ \/api\/.*$/gm)).toEqual([
      "  DELETE /api/c",
      "  GET /api/b/[...rest]",
      "  PATCH /api/a/[id]",
      "  POST /api/b/[...rest]",
    ]);
  });

  it("leaves out handlers outside /api, which serve the UI", () => {
    write("src/app/[[...path]]/route.ts", "export function GET() {}");
    expect(run()).toMatchObject({ status: 0 });
  });

  it("names the kinds of case that a handler still needs", () => {
    write("src/app/api/repos/route.ts", "export function GET() {}");
    cover("GET /api/repos", ["success", "bad-input"]);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain("GET /api/repos: signed-out, other-user");
  });

  it("accepts a handler in the list, and still shows it", () => {
    write("src/app/api/repos/route.ts", "export function GET() {}");
    write("contract/not-covered.json", ["GET /api/repos"]);
    const { status, output } = run();
    expect(status).toBe(0);
    expect(output).toContain("GET /api/repos");
  });

  it.each([
    ["has cases", "GET /api/tags"],
    ["does not exist", "GET /api/gone"],
  ])("makes the list shrink when a handler on it %s", (_name, handler) => {
    write("contract/not-covered.json", [handler]);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain(handler);
  });

  it("fails on a case for a handler that does not exist", () => {
    cover("GET /api/gone");
    expect(run()).toMatchObject({ status: 1, output: expect.stringContaining("GET /api/gone") });
  });

  it("fails when a handler is live in both backends, whatever its parameters are called", () => {
    write("src/app/api/repos/[id]/route.ts", "export function GET() {}");
    cover("GET /api/repos/[id]");
    write("contract/rust-handlers.json", ["GET /api/repos/{repo_id}", "POST /api/repos/{repo_id}"]);
    write("contract/not-covered.json", ["POST /api/repos/{repo_id}"]);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain("Live in both backends (1)");
    expect(output).toContain("GET /api/repos/[id]");
  });

  it("fails when backends.json sends a handler's route to the other backend", () => {
    write("src/app/api/repos/[id]/route.ts", "export function GET() {}");
    cover("GET /api/repos/[id]");
    write("contract/rust-handlers.json", ["GET /api/tags/{id}"]);
    write("contract/not-covered.json", ["GET /api/tags/{id}"]);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain("Rust: GET /api/tags/{id}");
    expect(output).toContain("Next.js: GET /api/repos/[id]");
  });

  it("reads a * in a prefix of backends.json as one part of the address, and a prefix as whole parts", () => {
    write("backends.json", {
      routes: [
        { prefix: "/api/repos/*/tags", backend: "rust" },
        { prefix: "/api/", backend: "next" },
      ],
    });
    write("src/app/api/repos/[id]/route.ts", "export function GET() {}");
    write("src/app/api/repos/[id]/tagsets/route.ts", "export function GET() {}");
    for (const handler of ["GET /api/repos/[id]", "GET /api/repos/[id]/tagsets", "POST /api/repos/[id]/tags"]) {
      cover(handler);
    }
    write("contract/rust-handlers.json", ["POST /api/repos/{id}/tags"]);
    expect(run()).toMatchObject({ status: 0 });
  });

  it("keeps a handler's cases when it moves to Rust", () => {
    cover("GET /api/repos/[id]");
    write("contract/rust-handlers.json", ["GET /api/repos/{repo_id}"]);
    expect(run()).toMatchObject({ status: 0 });
  });

  describe("compared with an earlier commit", () => {
    it("fails when the list gained a handler, and passes when it lost one", () => {
      write("src/app/api/repos/route.ts", "export function GET() {}\nexport function POST() {}");
      write("contract/not-covered.json", ["GET /api/repos", "POST /api/repos"]);
      git("init", "--quiet");
      git("add", ".");
      git("commit", "--quiet", "-m", "base");
      expect(run("--base", "HEAD")).toMatchObject({ status: 0 });

      write("contract/not-covered.json", ["GET /api/repos"]);
      cover("POST /api/repos");
      expect(run("--base", "HEAD")).toMatchObject({ status: 0 });

      write("src/app/api/new/route.ts", "export function GET() {}");
      write("contract/not-covered.json", ["GET /api/new", "GET /api/repos"]);
      expect(run()).toMatchObject({ status: 0 });
      expect(run("--base", "HEAD")).toMatchObject({
        status: 1,
        output: expect.stringMatching(/can only shrink[^]*GET \/api\/new/),
      });
    }, 20_000);

    it("accepts the first version of the list, but not a commit that does not exist", () => {
      git("init", "--quiet");
      git("add", "src");
      git("commit", "--quiet", "-m", "base");
      expect(run("--base", "HEAD")).toMatchObject({ status: 0 });
      expect(run("--base", "nowhere")).toMatchObject({ status: 1 });
    }, 20_000);
  });
});
