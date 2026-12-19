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
    // The published port is on the computer that runs Docker. When these tests run in a
    // container themselves (a self-hosted CI runner that shares that Docker), they reach
    // the app at its own address on Docker's network instead.
    const address = docker("inspect", "--format", "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}", id)
      .trim()
      .split(" ")[0];
    const origins = [`http://127.0.0.1:${port}`, ...(address ? [`http://${address}:6809`] : [])];
    const app = new RunningApp(id, origins);
    await app.ready();
    await check(app);
    docker("stop", "--time", "5", id);
  }
}

class RunningApp {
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
