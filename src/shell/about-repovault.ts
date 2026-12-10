import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Plugin, Rolldown } from "vite";
import { licenceText } from "../../scripts/licences/files.mjs";
import { findException, isAllowed, type Policy } from "../../scripts/licences/policy.mjs";

// What the About page shows: RepoVault's version and licence, as the module
// `virtual:about-repovault`, and the notices for other people's software, as the file
// `third-party-notices.txt` next to index.html. Every build writes that file.

const ROOT = resolve(import.meta.dirname, "../..");
const MODULE = "virtual:about-repovault";
const NOTICES = "third-party-notices.txt";

const read = (file: string) => readFileSync(join(ROOT, file), "utf8").replaceAll("\r\n", "\n");

/** The desktop app and the Docker image share the version of the Cargo workspace. */
function version() {
  const found = /^\[workspace\.package\]\n(?:(?!\[).*\n)*?version = "([^"]+)"/m.exec(read("Cargo.toml"));
  if (!found) throw new Error("Cargo.toml has no version in [workspace.package].");
  return found[1];
}

interface Notice {
  name: string;
  version: string;
  licence: string;
  text: string;
}

/** The folder of the npm package that a file belongs to, or undefined for our own files. */
function packageFolder(id: string) {
  const file = id.replace(/^\0/, "").split("?")[0].replaceAll("\\", "/");
  return /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(file)?.[0];
}

/** The packages that our own stylesheet imports. Vite merges them in without a trace. */
function importedStyles(id: string): string[] {
  const file = id.split("?")[0];
  if (!file.endsWith(".css") || !existsSync(file) || packageFolder(file)) return [];
  return [...readFileSync(file, "utf8").matchAll(/@import\s+(?:url\()?["']([^"']+)/g)].flatMap(
    ([, path]) => {
      if (path.startsWith(".")) return importedStyles(resolve(dirname(file), path));
      const name = /^(?:@[^/]+\/)?[^/]+/.exec(path)![0];
      for (let folder = dirname(file); ; folder = dirname(folder)) {
        const found = join(folder, "node_modules", name);
        if (existsSync(found)) return [found];
        if (folder === dirname(folder)) return [];
      }
    },
  );
}

/** The folders of the packages in a bundle. */
function packagesIn(bundle: Rolldown.OutputBundle) {
  return Object.values(bundle)
    .flatMap((output) => (output.type === "chunk" ? Object.keys(output.modules) : []))
    .flatMap((id) => packageFolder(id) ?? importedStyles(id))
    .map((folder) => resolve(folder));
}

/** Fails when the licence isn't on the allowlist and no exception covers it. */
function npmNotice(folder: string, { allowed, exceptions }: Policy): Notice {
  const manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
  const licence: string | null = manifest.license ?? null;
  const accepted =
    (licence !== null && isAllowed(licence, allowed)) ||
    findException(exceptions.npm, manifest.name, licence);
  if (!accepted) {
    throw new Error(
      `The UI contains ${manifest.name}, whose licence (${licence ?? "none named"}) scripts/licences/policy.json doesn't accept.`,
    );
  }
  return {
    name: manifest.name,
    version: manifest.version,
    licence: licence ?? "see the text",
    text: licenceText(manifest.name, folder),
  };
}

function rustNotices(): Notice[] {
  const { crates, texts } = JSON.parse(read("src/generated/rust-notices.json")) as {
    crates: (Omit<Notice, "text"> & { text: number })[];
    texts: string[];
  };
  return crates.map((crate) => ({ ...crate, text: texts[crate.text] }));
}

const LINE = "=".repeat(80);

/** The packages that share a text, sorted by name, then the text. */
function section(title: string, notices: Notice[]) {
  const byText = new Map<string, Set<string>>();
  const sorted = notices
    .map((notice) => ({ label: `${notice.name} ${notice.version} (${notice.licence})`, text: notice.text }))
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  for (const { label, text } of sorted) {
    byText.set(text, (byText.get(text) ?? new Set()).add(label));
  }
  const parts = [...byText].map(([text, labels]) => `${[...labels].join("\n")}\n\n${text}`);
  return [`${LINE}\n${title}\n${LINE}`, parts.join(`\n\n${"-".repeat(80)}\n\n`)].join("\n\n");
}

/** `plugin` is for `plugins`, and `workerPlugin` for `worker.plugins` in the same config. */
export function aboutRepoVault(): { plugin: Plugin; workerPlugin: Plugin } {
  // Vite bundles each web worker on its own, before it writes the rest.
  const inWorkers = new Set<string>();
  const workerPlugin: Plugin = {
    name: "repovault:about-workers",
    generateBundle(_options, bundle) {
      for (const folder of packagesIn(bundle)) inWorkers.add(folder);
    },
  };
  const plugin: Plugin = {
    name: "repovault:about",
    resolveId: (id) => (id === MODULE ? `\0${MODULE}` : undefined),
    load(id) {
      if (id !== `\0${MODULE}`) return;
      const about = { version: version(), licence: read("LICENSE").trim() };
      return Object.entries(about)
        .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`)
        .join("\n");
    },
    generateBundle(_options, bundle) {
      const policy = JSON.parse(read("scripts/licences/policy.json")) as Policy;
      const npm = [...new Set([...packagesIn(bundle), ...inWorkers])];
      const source = [
        "RepoVault includes the software below. Each part names packages, their versions and",
        "their licences, and gives the text of the licence.",
        "",
        section("npm packages in the user interface", npm.map((folder) => npmNotice(folder, policy))),
        "",
        section("Rust crates in the programs", rustNotices()),
        "",
      ].join("\n");
      // The mark at the start makes every browser read the file as UTF-8.
      this.emitFile({ type: "asset", fileName: NOTICES, source: `﻿${source}` });
    },
    // Only a build knows what is in the bundle.
    configureServer(server) {
      server.middlewares.use(`/${NOTICES}`, (_request, response) => {
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end("The development server doesn't have the notices. `npm run build:shell` writes them to dist.");
      });
    },
  };
  return { plugin, workerPlugin };
}
