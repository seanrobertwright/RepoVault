import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

/** Where the image keeps its data, the volume's mount point. */
export const DATA_DIR = "/app/data";
/** The user and group the app runs as, who must own its files. */
export const APP_USER = "10001:10001";

const containers: string[] = [];
const volumes: string[] = [];

/** Runs `docker` with `args` and returns its output. */
export function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/**
 * Runs `script` with `sh` as root in `image`, with each volume in `mounts` mounted at its
 * path, and returns its output. `input` goes to the script's standard input.
 */
export function asRoot(image: string, mounts: Record<string, string>, script: string, input?: Buffer | string) {
  const volumes = Object.entries(mounts).flatMap(([volume, path]) => ["-v", `${volume}:${path}`]);
  return execFileSync("docker", ["run", "--rm", "-i", "--user", "0", ...volumes, "--entrypoint", "sh", image, "-c", script], {
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
}

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** The settings every test start needs. */
const SETTINGS = [
  "--env",
  "REPOVAULT_PUBLIC_URL=http://localhost:6809",
  "--env",
  "GITHUB_CLIENT_ID=only-for-tests",
  "--env",
  "GITHUB_CLIENT_SECRET=only-for-tests",
  // The container listens on every address, so the server needs an allowlist.
  "--env",
  "AUTH_ALLOWED_GITHUB_LOGINS=ada",
];

/** A data volume, and the containers started on it one after another. */
export class Installation {
  private readonly volume = `repovault-test-${randomUUID()}`;

  constructor(private readonly image: string) {
    docker("volume", "create", this.volume);
    volumes.push(this.volume);
  }

  /** Runs `script` with `sh` as root, with the data volume mounted, and returns its output. */
  asRoot(script: string, input?: Buffer | string) {
    return asRoot(this.image, { [this.volume]: DATA_DIR }, script, input);
  }

  /**
   * Runs a `docker` command the app printed for a person to run, with this installation's
   * volume in place of `<volume>` and the image under test in place of the published one.
   */
  runPrinted(command: string) {
    const args = command
      .split(" ")
      .slice(1)
      .map((arg) =>
        arg.replace("<volume>", this.volume).replace(/^ghcr\.io\/seanrobertwright\/repovault:.+$/, this.image),
      );
    return docker(...args);
  }

  /** Starts the app where it should stop by itself, and returns its exit code and log. */
  refusedStart() {
    const name = `repovault-test-${randomUUID()}`;
    containers.push(name);
    const run = spawnSync("docker", ["run", "--name", name, "-v", `${this.volume}:${DATA_DIR}`, ...SETTINGS, this.image], {
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { status: run.status, log: `${run.stdout}${run.stderr}` };
  }

  /**
   * Starts the app, waits until it answers, calls `check`, then stops it. `image` is the
   * image under test unless given, such as the previous release.
   */
  async serve(check: (app: RunningApp) => Promise<void> = async () => {}, image = this.image) {
    const id = docker(
      "create",
      // Published on a free port of this computer only.
      "--publish",
      "127.0.0.1::6809",
      "--volume",
      `${this.volume}:${DATA_DIR}`,
      ...SETTINGS,
      image,
    ).trim();
    containers.push(id);
    docker("start", id);
    const app = runningApp(id);
    await app.ready();
    await check(app);
    docker("stop", "--time", "5", id);
  }
}

/** The app in a running container that publishes port 6809. */
export function runningApp(id: string) {
  const port = docker("port", id, "6809/tcp").trim().split("\n")[0].split(":").pop();
  // The published port is on the computer that runs Docker. When these tests run in a
  // container themselves (a self-hosted CI runner that shares that Docker), they reach
  // the app at its own address on Docker's network instead.
  const address = docker("inspect", "--format", "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}", id)
    .trim()
    .split(" ")[0];
  const origins = [`http://127.0.0.1:${port}`, ...(address ? [`http://${address}:6809`] : [])];
  return new RunningApp(id, origins);
}

export class RunningApp {
  /** The first of `origins` that answers, once the app is ready. */
  private origin: string;

  constructor(
    private readonly id: string,
    private readonly origins: string[],
  ) {
    this.origin = origins[0];
  }

  async get(path: string, origin = this.origin): Promise<Answer | null> {
    try {
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(5_000) });
      return { status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
    } catch {
      return null;
    }
  }

  async ready() {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (docker("inspect", "--format", "{{.State.Running}}", this.id).trim() !== "true") break;
      for (const origin of this.origins) {
        if ((await this.get("/healthz", origin))?.status === 200) {
          this.origin = origin;
          return;
        }
      }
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
}
