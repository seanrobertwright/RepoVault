// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createAIProvider } from "../provider-factory";
import type { AIProviderConfig } from "../types";

describe("createAIProvider", () => {
  it("returns null when provider is none", async () => {
    const config: AIProviderConfig = {
      provider: "none",
      apiKey: "key",
      model: "model",
      endpointUrl: "",
    };
    expect(await createAIProvider(config)).toBeNull();
  });

  it("returns null when apiKey is empty", async () => {
    const config: AIProviderConfig = {
      provider: "openai-compat",
      apiKey: "",
      model: "gpt-4o",
      endpointUrl: "",
    };
    expect(await createAIProvider(config)).toBeNull();
  });

  it("returns an AIProvider for openai-compat", async () => {
    const config: AIProviderConfig = {
      provider: "openai-compat",
      apiKey: "test-key",
      model: "gpt-4o",
      endpointUrl: "https://api.example.com/v1",
    };
    const provider = await createAIProvider(config);
    expect(provider).not.toBeNull();
    expect(provider).toHaveProperty("chat");
    expect(provider).toHaveProperty("streamChat");
  });

  it("returns an AIProvider for openrouter with a real key and default endpoint", async () => {
    const config: AIProviderConfig = {
      provider: "openrouter",
      apiKey: "test-key",
      model: "openai/gpt-4o-mini",
      endpointUrl: "",
    };
    const provider = await createAIProvider(config);
    expect(provider).not.toBeNull();
    expect(provider).toHaveProperty("chat");
    expect(provider).toHaveProperty("streamChat");
  });

  it("returns null for openrouter with an empty apiKey", async () => {
    const config: AIProviderConfig = {
      provider: "openrouter",
      apiKey: "",
      model: "openai/gpt-4o-mini",
      endpointUrl: "",
    };
    expect(await createAIProvider(config)).toBeNull();
  });

  it("returns an AIProvider for local AI with a blank apiKey (Pitfall 1)", async () => {
    const config: AIProviderConfig = {
      provider: "local",
      apiKey: "",
      model: "llama3.1",
      endpointUrl: "",
    };
    const provider = await createAIProvider(config);
    expect(provider).not.toBeNull();
    expect(provider).toHaveProperty("chat");
    expect(provider).toHaveProperty("streamChat");
  });

  it("returns an AIProvider for anthropic", async () => {
    const config: AIProviderConfig = {
      provider: "anthropic",
      apiKey: "test-key",
      model: "claude-sonnet-4-20250514",
      endpointUrl: "",
    };
    const provider = await createAIProvider(config);
    expect(provider).not.toBeNull();
    expect(provider).toHaveProperty("chat");
    expect(provider).toHaveProperty("streamChat");
  });

  it("returns null for unknown provider", async () => {
    const config: AIProviderConfig = {
      provider: "unknown" as AIProviderConfig["provider"],
      apiKey: "test-key",
      model: "model",
      endpointUrl: "",
    };
    const provider = await createAIProvider(config);
    expect(provider).toBeNull();
  });

  it("does not construct a CLI provider in remote deployment mode (D-04 execution-path gate, CR-01)", async () => {
    const saved = process.env.DEPLOYMENT_MODE;
    process.env.DEPLOYMENT_MODE = "remote";
    try {
      const config: AIProviderConfig = {
        provider: "codex-cli",
        apiKey: "",
        model: "gpt-4o-mini",
        endpointUrl: "",
      };
      // availableInRemote === false for every CLI provider, so the factory must
      // short-circuit to null before any host-credential lookup runs.
      expect(await createAIProvider(config)).toBeNull();
    } finally {
      if (saved === undefined) delete process.env.DEPLOYMENT_MODE;
      else process.env.DEPLOYMENT_MODE = saved;
    }
  });

  it("still constructs a remote-capable provider in remote deployment mode", async () => {
    const saved = process.env.DEPLOYMENT_MODE;
    process.env.DEPLOYMENT_MODE = "remote";
    try {
      const config: AIProviderConfig = {
        provider: "openrouter",
        apiKey: "test-key",
        model: "openai/gpt-4o-mini",
        endpointUrl: "",
      };
      const provider = await createAIProvider(config);
      expect(provider).not.toBeNull();
    } finally {
      if (saved === undefined) delete process.env.DEPLOYMENT_MODE;
      else process.env.DEPLOYMENT_MODE = saved;
    }
  });
});
