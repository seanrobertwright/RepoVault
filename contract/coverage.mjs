#!/usr/bin/env node
// Lists the API handlers, which are all live in the Rust server, and fails unless:
// - every handler has all the kinds of case;
// - no case is for a handler that doesn't exist;
// - no TypeScript route handler is left (Next.js and its routes were removed).
//
// The cases are read from the golden files. `npm run contract` proves that each
// golden file has a case.
//
// Usage: node contract/coverage.mjs [--root <folder>]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import ts from "typescript";
import { KINDS } from "./harness/kinds.mjs";

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

const { values: options } = parseArgs({
  options: { root: { type: "string", default: "." } },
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

/** The handlers in Next.js route files, which must all be gone. */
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

/** Parameters lose their names, so `[id]` in older golden files and `{id}` match. */
const keyOf = (handler) =>
  handler.replace(/\[\[?\.\.\.[^\]]*\]?\]|\{\*[^}]*\}/g, "{*}").replace(/\[[^\]]*\]|\{(?!\*)[^}]*\}/g, "{}");

const byKey = (handlers) => new Map(handlers.map((handler) => [keyOf(handler), handler]));

const typescript = byKey(typescriptHandlers());
const rust = byKey(readJson("contract/rust-handlers.json"));

const covered = new Map();
for (const file of files("contract/golden").filter((name) => name.endsWith(".json"))) {
  const { handler, kind } = readJson(`contract/golden/${file}`);
  const key = keyOf(handler);
  covered.set(key, { handler, kinds: new Set([...(covered.get(key)?.kinds ?? []), kind]) });
}

let failed = false;

function report(title, lines, isProblem) {
  if (isProblem && lines.length === 0) return;
  if (isProblem) failed = true;
  console.log(`${isProblem ? "FAIL " : ""}${title} (${lines.length})`);
  for (const line of lines.sort()) console.log(`  ${line}`);
}

report("Live in Rust", [...rust.values()], false);
report("Live in TypeScript", [...typescript.values()], typescript.size > 0);
report(
  "Write cases for these",
  [...rust].filter(([key]) => !covered.has(key)).map(([, handler]) => `needs cases: ${handler}`),
  true,
);
report(
  "These handlers need more kinds of case",
  [...rust].flatMap(([key, handler]) => {
    const kinds = covered.get(key)?.kinds;
    const missing = kinds ? KINDS.filter((kind) => !kinds.has(kind)) : [];
    return missing.length > 0 ? [`${handler}: ${missing.join(", ")}`] : [];
  }),
  true,
);
report(
  "These cases are for handlers that don't exist",
  [...covered].filter(([key]) => !rust.has(key)).map(([, { handler }]) => handler),
  true,
);

process.exit(failed ? 1 : 0);
