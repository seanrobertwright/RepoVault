#!/usr/bin/env node
// Lists the API handlers (method and route) that have no contract cases, and
// those that are live in both backends. Fails unless:
// - every handler has all the kinds of case, or is in not-covered.json;
// - not-covered.json holds only handlers that exist and have no cases;
// - not-covered.json gained nothing since the commit given with --base;
// - no handler is live in both backends, and no case is for a missing handler;
// - backends.json sends each handler's route to the backend it is in.
//
// The cases are read from the golden files. `npm run contract` proves that each
// golden file has a case.
//
// Usage: node contract/coverage.mjs [--base <commit>] [--root <folder>]
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import ts from "typescript";
import { ownerOf as ownerOfPath } from "../backends.mjs";
import { KINDS } from "./harness/kinds.mjs";

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const NOT_COVERED = "contract/not-covered.json";

const { values: options } = parseArgs({
  options: { base: { type: "string" }, root: { type: "string", default: "." } },
});
const root = resolve(options.root);

const readJson = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));

/** Files under a folder, with forward slashes, relative to it. */
function files(folder) {
  const path = join(root, folder);
  if (!existsSync(path)) return [];
  return readdirSync(path, { recursive: true, encoding: "utf8" }).map((file) => file.replaceAll("\\", "/"));
}

/** The names a TypeScript file exports. */
function exportedNames(file) {
  const source = ts.createSourceFile(file, readFileSync(join(root, file), "utf8"), ts.ScriptTarget.Latest);
  return source.statements.flatMap((statement) => {
    if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      return clause && ts.isNamedExports(clause) ? clause.elements.map(({ name }) => name.text) : [];
    }
    const exported = ts.canHaveModifiers(statement)
      && ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) return [];
    if (ts.isFunctionDeclaration(statement)) return statement.name ? [statement.name.text] : [];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations.flatMap(({ name }) =>
      ts.isIdentifier(name) ? [name.text] : name.elements.map((element) => element.name.text),
    );
  });
}

function typescriptHandlers() {
  return files("src/app/api")
    .filter((file) => /(^|\/)route\.tsx?$/.test(file))
    .flatMap((file) => {
      const folders = file.split("/").slice(0, -1);
      // Next.js leaves (group) folders out of the address.
      const route = folders.filter((folder) => !/^\(.*\)$/.test(folder)).join("/");
      return exportedNames(`src/app/api/${file}`)
        .filter((name) => METHODS.has(name))
        .map((method) => `${method} /api/${route}`);
    });
}

/** The same for both backends: parameters lose their names, `[id]` and `{id}` alike. */
const keyOf = (handler) =>
  handler.replace(/\[\[?\.\.\.[^\]]*\]?\]|\{\*[^}]*\}/g, "{*}").replace(/\[[^\]]*\]|\{(?!\*)[^}]*\}/g, "{}");

const byKey = (handlers) => new Map(handlers.map((handler) => [keyOf(handler), handler]));

/** The list as it was in an earlier commit, or null if it wasn't there yet. */
function earlierList(commit) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" });
  git("rev-parse", "--verify", "--quiet", `${commit}^{commit}`);
  if (git("ls-tree", commit, "--", NOT_COVERED) === "") return null;
  return JSON.parse(git("show", `${commit}:./${NOT_COVERED}`));
}

const typescript = byKey(typescriptHandlers());
const rust = byKey(readJson("contract/rust-handlers.json"));
const handlers = new Map([...rust, ...typescript]);
const listed = byKey(readJson(NOT_COVERED));

const covered = new Map();
for (const file of files("contract/golden").filter((name) => name.endsWith(".json"))) {
  const { handler, kind } = readJson(`contract/golden/${file}`);
  const key = keyOf(handler);
  covered.set(key, { handler, kinds: new Set([...(covered.get(key)?.kinds ?? []), kind]) });
}

const without = (first, ...others) =>
  [...first].filter(([key]) => !others.some((other) => other.has(key))).map(([, handler]) => handler);

const noCases = without(handlers, covered);
const inBoth = [...typescript].filter(([key]) => rust.has(key)).map(([, handler]) => handler);
let failed = false;

function report(title, lines, isProblem) {
  if (isProblem && lines.length === 0) return;
  if (isProblem) failed = true;
  console.log(`${isProblem ? "FAIL " : ""}${title} (${lines.length})`);
  for (const line of lines.sort()) console.log(`  ${line}`);
}

report("Handlers with no cases", noCases, false);
report("Live in Rust", [...rust.values()], false);
report("Live in both backends", inBoth, inBoth.length > 0);

// The development proxy and the suite send each route to the backend that backends.json names.
const owners = readJson("backends.json").routes;
const ownerOf = (handler) => ownerOfPath(owners, handler.slice(handler.indexOf(" ") + 1));
report(
  "backends.json sends these handlers' routes to the other backend",
  [
    ...[...rust.values()].filter((handler) => ownerOf(handler) !== "rust").map((handler) => `Rust: ${handler}`),
    ...[...typescript.values()].filter((handler) => ownerOf(handler) !== "next").map((handler) => `Next.js: ${handler}`),
  ],
  true,
);

report(
  `Write cases for these. ${NOT_COVERED} is only for handlers older than the suite`,
  without(handlers, covered, listed).map((handler) => `needs cases: ${handler}`),
  true,
);
report(
  "These handlers need more kinds of case",
  [...covered.values()].flatMap(({ handler, kinds }) => {
    const missing = KINDS.filter((kind) => !kinds.has(kind));
    return missing.length > 0 ? [`${handler}: ${missing.join(", ")}`] : [];
  }),
  true,
);
report(
  `Remove these from ${NOT_COVERED}, because they have cases or no longer exist`,
  [...listed].filter(([key]) => covered.has(key) || !handlers.has(key)).map(([, handler]) => handler),
  true,
);
report(
  "These cases are for handlers that don't exist",
  [...covered].filter(([key]) => !handlers.has(key)).map(([, { handler }]) => handler),
  true,
);
if (options.base !== undefined) {
  const earlier = earlierList(options.base);
  report(
    `${NOT_COVERED} can only shrink, but gained these`,
    earlier ? without(listed, byKey(earlier)) : [],
    true,
  );
}

process.exit(failed ? 1 : 0);
