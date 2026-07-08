// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  PROVIDER_REGISTRY,
  filterProvidersForMode,
  getProviderDescriptor,
} from "../provider-registry";

describe("PROVIDER_REGISTRY", () => {
  it("every descriptor has a non-empty label and shortLabel", () => {
    for (const p of PROVIDER_REGISTRY) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.shortLabel.length).toBeGreaterThan(0);
    }
  });
});

describe("getProviderDescriptor", () => {
  it("relabels github-copilot as 'GitHub Models' while keeping its id (PROV-05, D-00c)", () => {
    const gh = getProviderDescriptor("github-copilot");
    expect(gh).toBeDefined();
    expect(gh?.label).toBe("GitHub Models");
    expect(gh?.id).toBe("github-copilot");
  });

  it("returns undefined for an unknown id", () => {
    expect(getProviderDescriptor("does-not-exist")).toBeUndefined();
  });
});

describe("filterProvidersForMode", () => {
  it("excludes every CLI provider in remote mode (D-04)", () => {
    const remote = filterProvidersForMode("remote");
    expect(remote.every((p) => p.isCliProvider === false)).toBe(true);
  });

  it("includes the remote-capable providers in remote mode (D-00b)", () => {
    const ids = filterProvidersForMode("remote").map((p) => p.id);
    expect(ids).toContain("openrouter");
    expect(ids).toContain("local");
    expect(ids).toContain("anthropic");
    expect(ids).toContain("openai-compat");
  });

  it("returns every descriptor in local mode", () => {
    const local = filterProvidersForMode("local");
    expect(local.length).toBe(PROVIDER_REGISTRY.length);
  });
});

describe("new provider descriptors", () => {
  it("local is keyless with an 'ollama' placeholder key (PROV-02)", () => {
    const local = getProviderDescriptor("local");
    expect(local?.requiresApiKey).toBe(false);
    expect(local?.placeholderKey).toBe("ollama");
  });

  it("openrouter requires a key and prefills its endpoint (PROV-01)", () => {
    const openrouter = getProviderDescriptor("openrouter");
    expect(openrouter?.requiresApiKey).toBe(true);
    expect(openrouter?.defaultEndpoint).toBe("https://openrouter.ai/api/v1");
  });

  it("gemini-cli stays local-only (D-03)", () => {
    const gemini = getProviderDescriptor("gemini-cli");
    expect(gemini?.isCliProvider).toBe(true);
    expect(gemini?.availableInRemote).toBe(false);
  });
});
