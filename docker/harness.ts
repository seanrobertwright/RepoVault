import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const DATA_DIR = "/app/data";

const containers: string[] = [];
const volumes: string[] = [];

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** A data volume, and the containers started on it one after another. */
export class Installation {
  private readonly volume = `repovault-test-${randomUUID()}`;

  constructor(private readonly image: string) {
    docker("volume", "create", this.volume);
    volumes.push(this.volume);
  }

  /** Starts the app, waits until it answers, calls `check`, then stops it. */
  async serve(check: (app: RunningApp) => Promise<void> = async () => {}) {
    const id = docker(
      "create",
      // Published on a free port of this computer only.
      "--publish",
      "127.0.0.1::6809",
      "--volume",
      `${this.volume}:${DATA_DIR}`,
      "--env",
      "REPOVAULT_PUBLIC_URL=http://localhost:6809",
      "--env",
      "GITHUB_CLIENT_ID=only-for-tests",
      "--env",
      "GITHUB_CLIENT_SECRET=only-for-tests",
      // The container listens on every address, so the server needs an allowlist.
      "--env",
      "AUTH_ALLOWED_GITHUB_LOGINS=ada",
      this.image,
    ).trim();
    containers.push(id);
    docker("start", id);
    const port = docker("port", id, "6809/tcp").trim().split("\n")[0].split(":").pop();
    const app = new RunningApp(id, `http://127.0.0.1:${port}`);
    await app.ready();
    await check(app);
    docker("stop", "--time", "5", id);
  }
}

class RunningApp {
  constructor(
    private readonly id: string,
    private readonly origin: string,
  ) {}

  async get(path: string): Promise<Answer | null> {
    try {
      const response = await fetch(this.origin + path);
      return { status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
    } catch {
      return null;
    }
  }

  async ready() {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (docker("inspect", "--format", "{{.State.Running}}", this.id).trim() !== "true") break;
      if ((await this.get("/healthz"))?.status === 200) return;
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
