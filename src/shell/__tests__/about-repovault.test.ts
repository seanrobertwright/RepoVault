// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { build, type Rolldown } from "vite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { aboutRepoVault } from "../about-repovault";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(resolve("src/shell/__tests__/build-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function write(file: string, content: string) {
  mkdirSync(dirname(join(folder, file)), { recursive: true });
  writeFileSync(join(folder, file), content);
}

/** Installs a small package where only the files of this test find it. */
function install(name: string, licence: string | undefined, files: Record<string, string>) {
  const manifest = { name, version: "1.2.3", license: licence, main: "index.js" };
  write(`node_modules/${name}/package.json`, JSON.stringify(manifest));
  for (const [file, content] of Object.entries(files)) write(`node_modules/${name}/${file}`, content);
}

/** A function that the bundler can't replace by its result. */
const CODE = "export const x = () => document.title;";

/** Builds `entry.ts`, and returns the code and the notices. */
async function buildEntry(entry: string) {
  write("entry.ts", entry);
  const about = aboutRepoVault();
  const { output } = (await build({
    configFile: false,
    root: folder,
    logLevel: "silent",
    css: { postcss: {} },
    plugins: [about.plugin],
    worker: { plugins: () => [about.workerPlugin] },
    build: { write: false, rollupOptions: { input: join(folder, "entry.ts") } },
  })) as Rolldown.RolldownOutput;
  const notices = output.find((file) => file.fileName === "third-party-notices.txt");
  return {
    code: output.map((file) => (file.type === "chunk" ? file.code : "")).join("\n"),
    notices: notices?.type === "asset" ? String(notices.source) : "",
  };
}

it("lists the packages in the bundle with their licences, and no others", async () => {
  install("used", "MIT", { "index.js": "export const used = 'used';", LICENSE: "Copyright Ada\r\nBe kind." });
  install("also-used", "MIT", { "index.js": "export const also = 'also';", "license.md": "Copyright Ada\nBe kind." });
  install("unused", "MIT", { "index.js": "export const unused = 1;", LICENSE: "Copyright Nobody" });
  install("with-notices", "Apache-2.0", {
    "index.js": "export const more = 'more';",
    LICENSE: "Copyright Grace",
    "ThirdPartyNotices.txt": "Contains code by Linus",
  });

  const { notices } = await buildEntry(
    'import { used } from "used"; import { also } from "also-used"; import { more } from "with-notices"; console.log(used, also, more);',
  );

  expect(notices).toContain("used 1.2.3 (MIT)");
  expect(notices).toContain("also-used 1.2.3 (MIT)");
  expect(notices).toContain("with-notices 1.2.3 (Apache-2.0)");
  expect(notices).toContain("Copyright Grace");
  expect(notices).toContain("Contains code by Linus");
  expect(notices).not.toContain("Copyright Nobody");
  // Packages with the same text share it.
  expect(notices.match(/Copyright Ada\nBe kind\./g)).toHaveLength(1);
});

it("lists what stylesheets, fonts and workers bring in", async () => {
  install("a-font", "OFL-1.1", { "a.css": "@font-face{font-family:A;src:url(./a.woff2)}", "a.woff2": "font", LICENSE: "Copyright Font" });
  install("a-theme", "MIT", { "theme.css": "a{color:red}", LICENSE: "Copyright Theme" });
  install("in-worker", "MIT", { "index.js": "export const work = 'work';", LICENSE: "Copyright Worker" });
  write("styles.css", '@import "a-theme/theme.css";\nbody { margin: 0 }');
  write("worker.ts", 'import { work } from "in-worker"; postMessage(work);');

  const { notices } = await buildEntry(
    'import "a-font/a.css"; import "./styles.css"; new Worker(new URL("./worker.ts", import.meta.url));',
  );

  expect(notices).toContain("Copyright Font");
  expect(notices).toContain("Copyright Theme");
  expect(notices).toContain("Copyright Worker");
});

it("lists the crates of the Rust programs", async () => {
  const { notices } = await buildEntry("console.log(1);");

  const [, axum] = /name = "axum"\r?\nversion = "([^"]+)"/.exec(readFileSync(resolve("Cargo.lock"), "utf8"))!;
  expect(notices).toContain(`axum ${axum} (MIT)`);
  expect(notices).toContain("Copyright (c) 2019 axum Contributors");
});

it.each([
  ["a licence that isn't allowed", "GPL-3.0-only"],
  ["no licence", undefined],
])("fails when a bundled package has %s", async (_case, licence) => {
  install("strict", licence, { "index.js": CODE, LICENSE: "Copyleft" });

  await expect(buildEntry('import { x } from "strict"; console.log(x());')).rejects.toThrow(/strict/);
});

it("fails when a bundled package has no licence text", async () => {
  install("silent", "MIT", { "index.js": CODE });

  await expect(buildEntry('import { x } from "silent"; console.log(x());')).rejects.toThrow(/silent has no licence file/);
});

it("gives the UI the version in Cargo.toml and RepoVault's licence", async () => {
  const { code } = await buildEntry(
    'import { version, licence } from "virtual:about-repovault"; console.log(version, licence);',
  );

  const [, version] = /\[workspace\.package\]\r?\nversion = "([^"]+)"/.exec(readFileSync(resolve("Cargo.toml"), "utf8"))!;
  expect(code).toContain(version);
  expect(code).toContain("Permission is hereby granted, free of charge");
});
