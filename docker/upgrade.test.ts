import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { afterEach, expect, inject, it } from "vitest";
import { cleanUp, Installation, reach } from "./harness";

// Moving a Docker install of the Node version (1.x) to this one. 1.x ran as root, so its
// volumes hold root's files.

const FIXTURES = "crates/core/tests/fixtures";
const folders: string[] = [];
const projects: (() => void)[] = [];

afterEach(() => {
  for (const down of projects.splice(0)) down();
  cleanUp();
  for (const folder of folders.splice(0)) {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // On Windows the database driver can hold a file a little after it is closed.
      // The folder is in the system's temporary folder, which is cleaned anyway.
    }
  }
});

function temporaryFolder() {
  const folder = mkdtempSync(join(tmpdir(), "repovault-upgrade-"));
  folders.push(folder);
  return folder;
}

/** A database file as 1.x left it: its migrations applied, and one person's data. */
async function oneXDatabase() {
  const file = join(temporaryFolder(), "dev.db");
  const database = createClient({ url: pathToFileURL(file).href });
  await database.executeMultiple(
    ["migrate-deploy.sql", "one-user.sql", "every-table.sql"].map((name) => readFileSync(join(FIXTURES, name), "utf8")).join("\n"),
  );
  database.close();
  return readFileSync(file);
}

/** Reads a database file, and closes it. */
async function query<T>(bytes: Buffer, sql: string) {
  const file = join(temporaryFolder(), "copy.db");
  writeFileSync(file, bytes);
  const database = createClient({ url: pathToFileURL(file).href });
  try {
    return (await database.execute(sql)).rows as T[];
  } finally {
    database.close();
  }
}

function docker(args: string[], options: { input?: Buffer } = {}) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], ...options });
}

/** The checked-in Compose file, as its own project, running the image under test. */
class ComposeProject {
  readonly name = `repovault-upgrade-${randomUUID().slice(0, 8)}`;
  private readonly files: string[];

  constructor(image: string) {
    const folder = temporaryFolder();
    const override = join(folder, "override.yml");
    // Its own containers and a free port, so that it runs next to a real install.
    writeFileSync(
      override,
      `services:
  volume-owner:
    image: ${image}
  app:
    image: ${image}
    container_name: ${this.name}-app
    ports: !override
      - "127.0.0.1::6809"
  searxng:
    container_name: ${this.name}-searxng
`,
    );
    const env = join(folder, "env");
    writeFileSync(env, "GITHUB_CLIENT_ID=only-for-tests\nGITHUB_CLIENT_SECRET=only-for-tests\nAUTH_ALLOWED_GITHUB_LOGINS=ada\n");
    this.files = ["--file", "docker-compose.yml", "--file", override, "--env-file", env];
    projects.push(() => spawnSync("docker", this.args("down", "--volumes", "--remove-orphans", "--timeout", "1")));
  }

  args(...command: string[]) {
    return ["compose", "--project-name", this.name, "--project-directory", ".", ...this.files, ...command];
  }

  run(...command: string[]) {
    return docker(this.args(...command));
  }

  /** A volume of the project, made the way Compose makes it. */
  volume(name: string) {
    const full = `${this.name}_${name}`;
    docker([
      "volume",
      "create",
      "--label",
      `com.docker.compose.project=${this.name}`,
      "--label",
      `com.docker.compose.volume=${name}`,
      full,
    ]);
    return full;
  }

  exitCode(service: string) {
    const id = this.run("ps", "--all", "--quiet", service).trim();
    return Number(docker(["inspect", "--format", "{{.State.ExitCode}}", id]).trim());
  }
}

it("upgrades a 1.x volume with root-owned files under Compose, and keeps the data", async () => {
  const image = inject("image");
  const project = new ComposeProject(image);
  const data = project.volume("db_data");
  const home = project.volume("claude_data");
  const asRoot = (script: string, input?: Buffer) =>
    docker(
      ["run", "--rm", "-i", "--user", "0", "-v", `${data}:/app/data`, "-v", `${home}:/root`, "--entrypoint", "sh", image, "-c", script],
      { input },
    );
  asRoot(
    "cat > /app/data/dev.db && mkdir -p /app/data/backups /root/.claude " +
      "&& echo 1.x > /app/data/backups/from-1.x.db && echo '{}' > /root/.claude/.credentials.json " +
      "&& chown -R 0:0 /app/data /root && chmod 755 /app/data && chmod 700 /root/.claude " +
      "&& chmod 600 /root/.claude/.credentials.json",
    await oneXDatabase(),
  );

  project.run("up", "--detach", "app");
  expect(project.exitCode("volume-owner")).toBe(0);
  const app = reach(project.run("ps", "--quiet", "app").trim());
  await app.ready();

  // Stopping takes much less than the grace period Compose gives, and is clean.
  const started = performance.now();
  project.run("stop", "app");
  expect(performance.now() - started).toBeLessThan(25_000);
  expect(project.exitCode("app")).toBe(0);
  expect(project.run("logs", "app")).toContain("RepoVault has stopped");

  const owners = asRoot(
    "stat -c '%u:%g %n' /app/data/dev.db /app/data/backups/from-1.x.db /root/.claude /root/.claude/.credentials.json",
  );
  for (const line of owners.trim().split("\n")) expect(line).toMatch(/^10001:10001 /);
  expect(asRoot("cat /app/data/backups/from-1.x.db").trim()).toBe("1.x");
  // The backup it took before it migrated the database, next to the one from 1.x.
  expect(asRoot("ls /app/data/backups").trim().split("\n").length).toBeGreaterThan(1);

  const database = Buffer.from(asRoot("base64 /app/data/dev.db").replace(/\s/g, ""), "base64");
  expect(await query(database, "SELECT fullName, notes FROM Repo WHERE userId = 'ada' ORDER BY fullName")).toEqual([
    { fullName: "ada/engine", notes: `why I saved it: it's "good" – ✓` },
    { fullName: "ada/notes", notes: null },
  ]);
  expect(await query(database, "SELECT name FROM Collection WHERE userId = 'ada'")).toEqual([{ name: "Favourites" }]);
  expect(
    await query(
      database,
      "SELECT t.name FROM RepoTag rt JOIN Tag t ON t.id = rt.tagId JOIN Repo r ON r.id = rt.repoId WHERE r.fullName = 'ada/engine'",
    ),
  ).toEqual([{ name: "maths" }]);
});

it("without Compose, stops on a root-owned volume with the command that fixes it", async () => {
  const image = inject("image");
  const installation = new Installation(image);
  installation.asRoot("echo 1.x > /app/data/notes && chown -R 0:0 /app/data && chmod 755 /app/data");

  const refused = installation.refusedStart();
  expect(refused.status).toBe(1);
  const command = refused.log.match(/run: (docker run .+ \/app\/data)/)?.[1];
  expect(command, refused.log).toBeDefined();

  // The printed command, for this volume and the image under test.
  const args = command!
    .split(" ")
    .slice(1)
    .map((arg) => arg.replace("<volume>", installation.volume).replace(/^ghcr\.io\/seanrobertwright\/repovault:.+$/, image));
  docker(args);
  await installation.serve();
  expect(installation.asRoot("stat -c %u /app/data/notes").trim()).toBe("10001");
});
