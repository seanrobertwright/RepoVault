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
});
