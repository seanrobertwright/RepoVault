import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// The Compose file as Docker Compose reads it. Nothing here starts a container.

const folder = mkdtempSync(join(tmpdir(), "repovault-compose-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The settings a person puts in `.env`, without the ones `omit` names. */
function envFile(omit: string[] = [], extra: Record<string, string> = {}) {
  const values: Record<string, string> = {
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-password",
    AUTH_ALLOWED_GITHUB_LOGINS: "ada",
    ...extra,
  };
  const file = join(folder, `env-${Object.keys(values).length}-${omit.join("-")}-${Object.keys(extra).join("-")}`);
  writeFileSync(
    file,
    Object.entries(values)
      .filter(([name]) => !omit.includes(name))
      .map(([name, value]) => `${name}=${value}\n`)
      .join(""),
  );
  return file;
}

/** Runs `docker compose config` on the checked-in file, with only `env` as `.env`. */
function config(env: string) {
  const environment = { ...process.env };
  // A developer's own settings must not reach Compose.
  for (const name of Object.keys(environment)) {
    if (/^(AUTH_|GITHUB_|REPOVAULT_|NEXTAUTH_)/.test(name)) delete environment[name];
  }
  return spawnSync(
    "docker",
    ["compose", "--file", "docker-compose.yml", "--env-file", env, "config", "--format", "json"],
    { encoding: "utf8", env: environment },
  );
}

interface Service {
  image?: string;
  build?: unknown;
  user?: string;
  entrypoint?: string[];
  container_name?: string;
  ports?: { target: number; published: string; host_ip?: string }[];
  environment?: Record<string, string>;
  volumes?: { type: string; source: string; target: string; read_only?: boolean }[];
  read_only?: boolean;
  tmpfs?: string[];
  cap_drop?: string[];
  cap_add?: string[];
  security_opt?: string[];
  stop_grace_period?: string;
  depends_on?: Record<string, { condition: string }>;
  restart?: string;
}

function services(): Record<string, Service> {
  const result = config(envFile());
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout).services;
}

const workspaceVersion = readFileSync("Cargo.toml", "utf8").match(/\[workspace\.package\]\s+version = "([^"]+)"/)![1];

describe("the Compose file", () => {
  it("stops with a clear message when the allowlist isn't set", () => {
    for (const env of [envFile(["AUTH_ALLOWED_GITHUB_LOGINS"]), envFile([], { AUTH_ALLOWED_GITHUB_LOGINS: "" })]) {
      const result = config(env);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("AUTH_ALLOWED_GITHUB_LOGINS");
      expect(result.stderr).toMatch(/GitHub logins/);
    }
  });

  it("pins the app to the exact version in Cargo.toml, with no latest tag anywhere", () => {
    const all = services();
    for (const name of ["app", "volume-owner"]) {
      expect(all[name].image).toBe(`ghcr.io/seanrobertwright/repovault:${workspaceVersion}`);
      expect(all[name].build).toBeUndefined();
    }
    for (const [name, service] of Object.entries(all)) {
      expect(service.image, name).toMatch(/:[0-9][^:@]*$/);
    }
    expect(readFileSync("docker-compose.yml", "utf8")).not.toMatch(/:latest\b/);
    expect(readFileSync("docker-compose.dev.yml", "utf8")).not.toMatch(/:latest\b/);
  });

  it("keeps the port, the loopback publish address, the volumes and SearXNG, without the agent", () => {
    const all = services();
    expect(Object.keys(all).sort()).toEqual(["app", "searxng", "volume-owner"]);
    const app = all.app;
    expect(app.ports).toEqual([expect.objectContaining({ target: 6809, published: "6809", host_ip: "127.0.0.1" })]);
    expect(app.volumes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "volume", source: "db_data", target: "/app/data" }),
        expect.objectContaining({ type: "volume", source: "claude_data" }),
      ]),
    );
    expect(app.environment?.SEARXNG_URL).toBe("http://searxng:8080");
    expect(all.searxng.container_name).toBe("repovault-searxng");
    expect(app.container_name).toBe("Repo-Vault");
  });

  it("runs the app as a non-root user, read-only, with a temporary /tmp and no privileges", () => {
    const app = services().app;
    expect(app.read_only).toBe(true);
    expect(app.tmpfs).toEqual(["/tmp"]);
    expect(app.cap_drop).toEqual(["ALL"]);
    expect(app.cap_add).toBeUndefined();
    expect(app.security_opt).toContain("no-new-privileges:true");
    // The image's own user, which isn't root.
    expect(app.user).toBeUndefined();
  });

  it("gives old volumes to the app's user once, before the app starts", () => {
    const all = services();
    const owner = all["volume-owner"];
    expect(owner.user).toBe("0:0");
    expect(owner.entrypoint?.slice(0, 3)).toEqual(["chown", "-R", "10001:10001"]);
    const app = all.app;
    for (const volume of app.volumes ?? []) {
      expect(owner.entrypoint).toContain(volume.target);
      expect(owner.volumes).toContainEqual(expect.objectContaining({ source: volume.source, target: volume.target }));
    }
    expect(owner.read_only).toBe(true);
    expect(owner.cap_drop).toEqual(["ALL"]);
    expect(owner.security_opt).toContain("no-new-privileges:true");
    expect(app.depends_on?.["volume-owner"]).toEqual(
      expect.objectContaining({ condition: "service_completed_successfully" }),
    );
  });

  it("gives the app longer to stop than the server's grace period and its quitting take", () => {
    // 20 seconds for running requests, 5 to quit and 1 for blocking tasks.
    const grace = services().app.stop_grace_period ?? "10s";
    const seconds = Number(grace.match(/^(\d+)s$/)?.[1]);
    expect(seconds).toBeGreaterThan(26);
  });
});
