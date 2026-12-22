// The live check: the Rust server against the real GitHub and the real AI services, with
// the owner's own token and keys. It runs by hand before a release, never in CI. See
// README.md in this folder.
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Client, createClient } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encryptedForRust } from "../harness/ai-keys";
import { liveSettings } from "../harness/live-settings";
import { spawnRust, withoutSettings } from "../harness/rust-backend";
import { signIn } from "../harness/sign-in";

const settings = liveSettings(process.env);

/** What the server printed. Git ignores it. */
const LOG = resolve("contract/live-server.log");
/**
 * A master key for this run only, never written down. The database holds a real GitHub
 * token, and a data folder that Windows keeps from being deleted then can't be read.
 */
const MASTER_KEY = randomBytes(32).toString("hex");
/** How long to wait for a sync or a classification of the small repo. */
const BACKGROUND_WORK = 180_000;

interface Provider {
  id: string;
  defaultModel: string;
  defaultEndpoint?: string;
  isCliProvider: boolean;
}

let baseUrl = "";
let stopServer = async () => {};
let client: Client;
let headers: Record<string, string> = {};
const folders: string[] = [];
/** The providers that answered, to show at the end. */
const answered: string[] = [];

function folder(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  folders.push(dir);
  return dir;
}

async function call(method: string, path: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...headers,
      // The server refuses a change without its own origin.
      origin: baseUrl,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status, json: json as Record<string, unknown> };
}

/** Waits until `done` returns true, checking every second. */
async function until(what: string, done: () => Promise<boolean>) {
  const deadline = Date.now() + BACKGROUND_WORK;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error(`Gave up waiting: ${what}`);
    await new Promise((wait) => setTimeout(wait, 1000));
  }
}

/** The GitHub account the token belongs to, asked of GitHub itself. */
async function githubAccount(token: string): Promise<{ id: number; login: string; name: string | null }> {
  const response = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`GitHub refused LIVE_GITHUB_TOKEN with ${response.status}.`);
  return (await response.json()) as { id: number; login: string; name: string | null };
}

beforeAll(async () => {
  const account = await githubAccount(settings.githubToken);
  const data = folder("repovault-live-");
  // The check needs no pages, only a page for the server to find.
  const ui = folder("repovault-live-ui-");
  writeFileSync(join(ui, "index.html"), '<!doctype html><div id="root"></div>');

  // The user's own home folder, so `claude`, `codex` and `gh` find their sign-ins, but
  // none of the check's own settings: the server gets the token from the database only.
  const environment = withoutSettings(process.env);
  for (const name of Object.keys(environment)) if (/^LIVE_/i.test(name)) delete environment[name];

  const server = await spawnRust(
    (address, port) => ({
      ...environment,
      REPOVAULT_DATA_DIR: data,
      REPOVAULT_UI_DIR: ui,
      REPOVAULT_BIND_ADDRESS: "127.0.0.1",
      REPOVAULT_PORT: String(port),
      REPOVAULT_PUBLIC_URL: address,
      REPOVAULT_MASTER_KEY: MASTER_KEY,
      // Sign-in isn't checked here, so the OAuth App needn't be real.
      GITHUB_CLIENT_ID: "live-check",
      GITHUB_CLIENT_SECRET: "live-check",
      // One person, so that the AI command-line tools may run.
      AUTH_ALLOWED_GITHUB_LOGINS: String(account.id),
      LOG_LEVEL: "debug",
    }),
    { skipBuild: settings.skipBuild, log: LOG },
  );
  baseUrl = server.baseUrl;
  stopServer = server.stop;

  client = createClient({ url: `file:${join(data, "dev.db").replaceAll("\\", "/")}` });
  const userId = "live-check-user";
  await client.execute({
    sql: "INSERT INTO User (id, name, githubId) VALUES (?, ?, ?)",
    args: [userId, account.name ?? account.login, String(account.id)],
  });
  await client.execute({
    sql: `INSERT INTO Account (id, userId, type, provider, providerAccountId, access_token)
          VALUES ('live-check-account', ?, 'oauth', 'github', ?, ?)`,
    args: [userId, String(account.id), encryptedForRust(settings.githubToken, MASTER_KEY)],
  });
  headers = await signIn(client, userId);
}, 600_000);

afterAll(async () => {
  console.log(
    answered.length
      ? `[live] These AI providers answered: ${answered.join(", ")}.`
      : "[live] No AI provider answered.",
  );
  client?.close();
  await stopServer();
  for (const dir of folders) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      // Windows can hold a file open briefly. A leftover temp folder isn't a failure.
      console.warn(`[live] Could not remove ${dir}:`, error);
    }
  }
});

describe("GitHub", () => {
  const [owner, name] = settings.repo.split("/");
  let repoId = "";

  it(`imports ${settings.repo}`, async () => {
    const { status, json } = await call("POST", "/api/repos/import-single", { fullName: settings.repo });
    expect(status, JSON.stringify(json)).toBe(201);
    repoId = String(json.id);
  });

  it("reads its README", async () => {
    const { status, json } = await call("GET", `/api/repos/${repoId}/readme`);
    expect(status, JSON.stringify(json)).toBe(200);
  });

  it("reads the notifications", async () => {
    const { status, json } = await call("GET", "/api/github/notifications");
    expect(status, JSON.stringify(json)).toBe(200);
  });

  it(
    "syncs its commits",
    async () => {
      const started = await call("POST", `/api/sync/repo/${owner}/${name}`);
      expect(started.status, JSON.stringify(started.json)).toBe(202);
      let last: Record<string, unknown> = {};
      await until("the sync to end", async () => {
        last = (await call("GET", `/api/sync/repo/${owner}/${name}/status`)).json;
        return last.status === "completed" || last.status === "failed";
      });
      expect(last.status, JSON.stringify(last)).toBe("completed");
      const { rows } = await client.execute({ sql: 'SELECT count(*) AS n FROM "Commit" WHERE repoId = ?', args: [repoId] });
      expect(Number(rows[0].n)).toBeGreaterThan(0);
    },
    BACKGROUND_WORK + 10_000,
  );
});

describe("AI", () => {
  let providers: Provider[] = [];
  /** Each provider that runs a program, and why it can't answer, or null when it can. */
  let notReady = new Map<string, string | null>();
  const ready = (id: string) => notReady.get(id) === null;

  beforeAll(async () => {
    providers = (await call("GET", "/api/settings/ai")).json.availableProviders as Provider[];
    const statuses = (await call("GET", "/api/ai/cli-status?refresh=true")).json.providers as Array<{
      id: string;
      state: string;
      message: string | null;
    }>;
    notReady = new Map(
      statuses.map(({ id, state, message }) => [id, state === "ready" ? null : `${state}: ${message}`]),
    );
  }, 120_000);

  it.each(settings.providers)(
    "%s answers with its default model",
    async (id) => {
      const provider = providers.find((each) => each.id === id);
      expect(provider, `The server offers no provider ${id}.`).toBeDefined();
      const key = settings.keys[id];
      if (provider!.isCliProvider) {
        const reason = notReady.has(id) ? notReady.get(id) : "the server didn't report it";
        // Thrown rather than compared, so that the whole reason is shown.
        if (reason !== null) throw new Error(`${id} isn't ready (${reason}). Fix it, or leave it out of LIVE_AI_PROVIDERS.`);
      } else {
        expect(key, `Set the key for ${id}, or leave it out of LIVE_AI_PROVIDERS.`).toBeTruthy();
      }
      const saved = await call("PUT", "/api/settings/ai", {
        provider: id,
        model: provider!.defaultModel,
        ...(key ? { apiKey: key } : {}),
        ...(provider!.defaultEndpoint ? { endpointUrl: provider!.defaultEndpoint } : {}),
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const { status, json } = await call("POST", "/api/ai/chat", {
        feature: "connectionTest",
        messages: [{ role: "user", content: "Reply with the single word OK." }],
        options: { maxTokens: 20, temperature: 0 },
      });
      expect(status, JSON.stringify(json)).toBe(200);
      expect(String(json.content).trim()).not.toBe("");
      answered.push(`${id} (${json.model})`);
    },
    300_000,
  );

  it(
    "classifies the repo's commits with Claude",
    async () => {
      if (!ready("claude-cli")) {
        expect(settings.keys.anthropic, "Classifying needs `claude` signed in, or ANTHROPIC_API_KEY.").toBeTruthy();
        const saved = await call("PUT", "/api/settings/ai", {
          provider: "anthropic",
          model: providers.find((each) => each.id === "anthropic")?.defaultModel,
          apiKey: settings.keys.anthropic,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      }
      const [owner, name] = settings.repo.split("/");
      const started = await call("POST", `/api/classify/repo/${owner}/${name}`);
      expect(started.status, JSON.stringify(started.json)).toBe(202);
      await until("a commit to be classified", async () => {
        // Reverts and merges are labelled by rule, as `deterministic-revert` and
        // `deterministic-merge`, without asking Claude.
        const { rows } = await client.execute(
          "SELECT count(*) AS n FROM CommitClassification WHERE status = 'classified' " +
            "AND modelUsed NOT LIKE 'deterministic-%'",
        );
        return Number(rows[0].n) > 0;
      });
    },
    BACKGROUND_WORK + 10_000,
  );
});
