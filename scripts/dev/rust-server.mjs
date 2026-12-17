#!/usr/bin/env node
// Starts the Rust backend for `npm run dev`, on the port that the Vite proxy sends its
// routes to (devPorts in backends.json), with the settings in `.env`.
//
// It shares the database that Next.js uses, `dev.db` in the repository's folder, so
// the data folder is that folder. Its master key and backups go there too, and Git
// ignores them.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const { devPorts } = JSON.parse(readFileSync("backends.json", "utf8"));
const env = { ...process.env };
// The Rust server stores AI keys read with this key again under its own key, which the
// TypeScript AI handlers can't read. They keep using it until they move to Rust (#68).
delete env.AI_ENCRYPTION_KEY;

const server = spawn(
  "cargo",
  [
    "run",
    "--quiet",
    "--package",
    "repovault-server",
    "--",
    "--port",
    String(devPorts.rust),
    "--public-url",
    "http://localhost:6809",
    "--data-dir",
    ".",
    // The page is served by Vite. The server only needs a folder that has one.
    "--ui-dir",
    "src/shell",
  ],
  { env, stdio: "inherit" },
);
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
