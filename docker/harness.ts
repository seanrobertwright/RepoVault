import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type Client } from "@libsql/client";

const PRISMA = resolve("node_modules/prisma/build/index.js");
const DATA_DIR = "/app/data";

const folders: string[] = [];
const containers: string[] = [];
const volumes: string[] = [];

function tempFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), "repovault-docker-"));
  folders.push(dir);
  return dir;
}

const fileUrl = (path: string) => `file:${path.replaceAll("\\", "/")}`;

function prisma(args: string[], database: string) {
  execFileSync(process.execPath, [PRISMA, ...args], {
    env: { ...process.env, DATABASE_URL: fileUrl(database) },
    stdio: "pipe",
  });
}

/** Opens a database file on the host, and closes it when `work` has finished. */
export async function withDatabase<T>(path: string, work: (db: Client) => Promise<T>) {
  const db = createClient({ url: fileUrl(path) });
  try {
    return await work(db);
  } finally {
    db.close();
  }
}

/** Runs one query and returns its rows as plain objects. */
export function query(path: string, sql: string) {
  return withDatabase(path, async (db) =>
    (await db.execute(sql)).rows.map((row) => ({ ...row })),
  );
}

/** The database an older version made: only migrations that sort before `before` have run. */
export function databaseBefore(before: string): string {
  const dir = tempFolder();
  const migrations = join(dir, "migrations");
  mkdirSync(migrations);
  cpSync("prisma/migrations/migration_lock.toml", join(migrations, "migration_lock.toml"));
  for (const name of readdirSync("prisma/migrations")) {
    if (/^\d/.test(name) && name < before) {
      cpSync(join("prisma/migrations", name), join(migrations, name), { recursive: true });
    }
  }
  const database = join(dir, "dev.db");
  const config = join(dir, "prisma.config.mjs");
  writeFileSync(
    config,
    `export default ${JSON.stringify({
      schema: resolve("prisma/schema.prisma"),
      migrations: { path: migrations },
      datasource: { url: fileUrl(database) },
    })};`,
  );
  prisma(["migrate", "deploy", "--config", config], database);
  return database;
}

/** A database made with `prisma db push`, which records no migration history. */
export function pushedDatabase(): string {
  const database = join(tempFolder(), "dev.db");
  prisma(["db", "push"], database);
  return database;
}

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** A data volume, and the containers started on it one after another. */
export class Installation {
  private readonly volume = `repovault-test-${randomUUID()}`;

  constructor(private readonly image: string) {
    docker("volume", "create", this.volume);
    volumes.push(this.volume);
  }

  /** Copies host files into the volume. */
  copyIn(...files: string[]) {
    const id = this.create([]);
    for (const file of files) docker("cp", file, `${id}:${DATA_DIR}/`);
  }

  /** Copies the volume to the host and returns the folder. */
  copyOut(): string {
    const dir = tempFolder();
    docker("cp", `${this.create([])}:${DATA_DIR}/.`, dir);
    return dir;
  }

  /** Runs a container that is expected to exit by itself. */
  run(...command: string[]) {
    const { status, stdout, stderr } = spawnSync(
      "docker",
      ["start", "--attach", this.create(command)],
      { encoding: "utf8", timeout: 90_000 },
    );
    return { status, output: stdout + stderr };
  }

  /** Starts the app, waits until it answers, calls `check`, then stops it. */
  async serve(check: (app: RunningApp) => void = () => {}) {
    const id = this.create([]);
    docker("start", id);
    const app = new RunningApp(id);
    await app.ready();
    check(app);
    docker("stop", "--time", "5", id);
  }

  private create(command: string[]): string {
    const id = docker(
      "create",
      // Starting must not download anything.
      "--network=none",
      "--volume",
      `${this.volume}:${DATA_DIR}`,
      "--env",
      `DATABASE_URL=file:${DATA_DIR}/dev.db`,
      "--env",
      "NEXTAUTH_URL=http://localhost:6809",
      "--env",
      "NEXTAUTH_SECRET=only-for-tests",
      "--env",
      "AUTH_TRUST_HOST=true",
      this.image,
      ...command,
    ).trim();
    containers.push(id);
    return id;
  }
}

const REQUEST = `
  fetch("http://127.0.0.1:6809" + process.argv[1], { headers: { cookie: process.argv[2] } })
    .then(async (r) => console.log(JSON.stringify({
      status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() })))`;

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

class RunningApp {
  constructor(private readonly id: string) {}

  /** Requests a path from inside the container, which has no network. */
  get(path: string, cookie = "") {
    const { status, stdout } = spawnSync(
      "docker",
      ["exec", this.id, "node", "-e", REQUEST, path, cookie],
      // The third-party notices are over a megabyte, spawnSync's default limit.
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    return status === 0 ? (JSON.parse(stdout) as Answer) : null;
  }

  async ready() {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (docker("inspect", "--format", "{{.State.Running}}", this.id).trim() !== "true") break;
      if (this.get("/login")?.status === 200) return;
      await new Promise((done) => setTimeout(done, 1000));
    }
    const { stdout, stderr } = spawnSync("docker", ["logs", this.id], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    throw new Error(`The app did not start:\n${stdout}${stderr}`);
  }
}

/** Removes everything the tests created, except the image. */
export function cleanUp() {
  for (const id of containers.splice(0)) spawnSync("docker", ["rm", "--force", id]);
  for (const name of volumes.splice(0)) spawnSync("docker", ["volume", "rm", "--force", name]);
  for (const dir of folders.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      // Windows can hold a database file open briefly after it is closed.
      console.warn(`Could not remove ${dir}:`, error);
    }
  }
}
