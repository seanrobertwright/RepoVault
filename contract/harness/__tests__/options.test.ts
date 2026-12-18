// @vitest-environment node
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseOptions } from "../options";

const EXTERNAL = {
  CONTRACT_BASE_URL: "http://127.0.0.1:7000/",
  CONTRACT_DATABASE_URL: "file:/tmp/contract.db",
  CONTRACT_UPSTREAM_PORT: "7001",
};

describe("contract suite options", () => {
  it("starts both backends by default", () => {
    expect(parseOptions({})).toEqual({ backend: "next", external: null, skipBuild: false });
  });

  it("can reuse the last build", () => {
    expect(parseOptions({ CONTRACT_SKIP_BUILD: "1" })).toEqual({ backend: "next", external: null, skipBuild: true });
  });

  it("uses a running server when it gets a base URL", () => {
    expect(parseOptions({ ...EXTERNAL, CONTRACT_BACKEND: "rust" })).toEqual({
      backend: "rust",
      external: {
        baseUrl: "http://127.0.0.1:7000",
        databaseUrl: "file:/tmp/contract.db",
        upstreamPort: 7001,
      },
    });
  });

  it("sends the routes that Rust owns to a running Rust server when it gets its URL", () => {
    expect(parseOptions({ ...EXTERNAL, CONTRACT_RUST_URL: "http://127.0.0.1:7002/" })).toMatchObject({
      external: { baseUrl: "http://127.0.0.1:7000", rustUrl: "http://127.0.0.1:7002" },
    });
  });

  it("knows the running server's home folder when it is given", () => {
    const home = resolve("contract-home");
    expect(parseOptions({ ...EXTERNAL, CONTRACT_HOME_DIR: home })).toMatchObject({ external: { homeDir: home } });
  });

  it.each([
    ["CONTRACT_HOME_DIR", { ...EXTERNAL, CONTRACT_HOME_DIR: "relative/home" }],
    ["CONTRACT_RUST_URL", { ...EXTERNAL, CONTRACT_RUST_URL: "localhost:7002" }],
    ["CONTRACT_BASE_URL", { ...EXTERNAL, CONTRACT_BASE_URL: "" }],
    ["CONTRACT_BASE_URL", { ...EXTERNAL, CONTRACT_BASE_URL: "localhost" }],
    ["CONTRACT_DATABASE_URL", { ...EXTERNAL, CONTRACT_DATABASE_URL: undefined }],
    ["CONTRACT_DATABASE_URL", { ...EXTERNAL, CONTRACT_DATABASE_URL: "libsql://example.com" }],
    ["CONTRACT_UPSTREAM_PORT", { ...EXTERNAL, CONTRACT_UPSTREAM_PORT: "" }],
    ["CONTRACT_UPSTREAM_PORT", { ...EXTERNAL, CONTRACT_UPSTREAM_PORT: "70000" }],
    ["CONTRACT_BACKEND", { CONTRACT_BACKEND: "go" }],
    ["CONTRACT_BASE_URL", { CONTRACT_BACKEND: "rust" }],
    ["CONTRACT_SKIP_BUILD", { CONTRACT_SKIP_BUILD: "true" }],
    ["CONTRACT_SKIP_BUILD", { CONTRACT_SKIP_BUILD: "" }],
    ["CONTRACT_SKIP_BUILD", { ...EXTERNAL, CONTRACT_SKIP_BUILD: "yes" }],
  ])("names %s when it is unusable", (name, env) => {
    expect(() => parseOptions(env)).toThrow(name);
  });
});
