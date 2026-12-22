import { describe, expect, it } from "vitest";
import { liveSettings } from "../live-settings";

const TOKEN = "github-token";

describe("the live check's settings", () => {
  it("needs only a GitHub token, and checks the providers whose keys are set", () => {
    const settings = liveSettings({ LIVE_GITHUB_TOKEN: TOKEN, ANTHROPIC_API_KEY: "a", GEMINI_API_KEY: "g" });
    expect(settings).toEqual({
      githubToken: TOKEN,
      repo: "octocat/Hello-World",
      providers: ["anthropic", "gemini"],
      keys: { anthropic: "a", gemini: "g" },
      skipBuild: false,
    });
  });

  it("takes Gemini's key from GOOGLE_GENERATIVE_AI_API_KEY too", () => {
    const settings = liveSettings({ LIVE_GITHUB_TOKEN: TOKEN, GOOGLE_GENERATIVE_AI_API_KEY: "g" });
    expect(settings.keys).toEqual({ gemini: "g" });
  });

  it("checks the providers LIVE_AI_PROVIDERS lists instead, command-line tools included", () => {
    const settings = liveSettings({
      LIVE_GITHUB_TOKEN: TOKEN,
      OPENAI_API_KEY: "o",
      LIVE_AI_PROVIDERS: " claude-cli, openai-compat ,github-copilot",
      LIVE_GITHUB_REPO: "rust-lang/rustlings",
      LIVE_SKIP_BUILD: "1",
    });
    expect(settings.providers).toEqual(["claude-cli", "openai-compat", "github-copilot"]);
    expect(settings.repo).toBe("rust-lang/rustlings");
    expect(settings.skipBuild).toBe(true);
  });

  it.each([
    [{}, "LIVE_GITHUB_TOKEN"],
    [{ LIVE_GITHUB_TOKEN: "  " }, "LIVE_GITHUB_TOKEN"],
    [{ LIVE_GITHUB_TOKEN: TOKEN }, "No AI provider to check"],
    [{ LIVE_GITHUB_TOKEN: TOKEN, LIVE_AI_PROVIDERS: "anthropic,gemini-cli" }, "gemini-cli"],
    [{ LIVE_GITHUB_TOKEN: TOKEN, LIVE_AI_PROVIDERS: " , " }, "No AI provider to check"],
    [{ LIVE_GITHUB_TOKEN: TOKEN, ANTHROPIC_API_KEY: "a", LIVE_GITHUB_REPO: "octocat" }, "LIVE_GITHUB_REPO"],
    [{ LIVE_GITHUB_TOKEN: TOKEN, ANTHROPIC_API_KEY: "a", LIVE_GITHUB_REPO: "a/b/c" }, "LIVE_GITHUB_REPO"],
    [{ LIVE_GITHUB_TOKEN: TOKEN, ANTHROPIC_API_KEY: "a", LIVE_SKIP_BUILD: "yes" }, "LIVE_SKIP_BUILD"],
  ])("refuses %j, naming the problem", (env, problem) => {
    expect(() => liveSettings(env)).toThrow(problem);
  });
});
