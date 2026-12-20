#!/usr/bin/env node
// Starts the Rust server for `npm run dev`, on the port that the Vite proxy sends the API
// to, with the settings in `.env`.
//
// Its data folder is the repository's folder, so the database is `dev.db` there. Its
// master key and backups go there too, and Git ignores them.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { RUST_DEV_PORT } from "./rust-port.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");

const server = spawn(
  "cargo",
  [
    "run",
    "--quiet",
    "--package",
    "repovault-server",
    "--",
    "--port",
    String(RUST_DEV_PORT),
    "--public-url",
    "http://localhost:6809",
    "--data-dir",
    ".",
    // The page is served by Vite. The server only needs a folder that has one.
    "--ui-dir",
    "src/shell",
  ],
  { stdio: "inherit" },
);
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
