// What the live check reads from its environment, checked before it starts anything.

/** The providers that answer with an API key, and the variables that hold their keys. */
const KEYS: Record<string, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  "openai-compat": ["OPENAI_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  gemini: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
};

/** The providers that run a program on this computer, with its own sign-in. */
const PROGRAMS = ["claude-cli", "codex-cli", "github-copilot"];

/** A repo name as GitHub writes it, `owner/name`. */
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export interface LiveSettings {
  githubToken: string;
  /** The public repo to import, read and sync, as `owner/name`. */
  repo: string;
  /** The AI providers to check, in order. */
  providers: string[];
  /** The API keys found, by provider. */
  keys: Record<string, string>;
  /** Whether to start the server already built in `target/debug`. */
  skipBuild: boolean;
}

/**
 * The live check's settings: `LIVE_GITHUB_TOKEN`, `LIVE_GITHUB_REPO`, `LIVE_AI_PROVIDERS`,
 * `LIVE_SKIP_BUILD` and the AI providers' keys. Throws, naming the variable, when one is
 * missing or malformed, or when there is no AI provider to check.
 */
export function liveSettings(env: Record<string, string | undefined>): LiveSettings {
  const value = (name: string) => env[name]?.trim() ?? "";

  const githubToken = value("LIVE_GITHUB_TOKEN");
  if (!githubToken) {
    throw new Error("Set LIVE_GITHUB_TOKEN to a GitHub token, such as the one `gh auth token` prints.");
  }

  const repo = value("LIVE_GITHUB_REPO") || "octocat/Hello-World";
  if (!REPO.test(repo)) throw new Error(`LIVE_GITHUB_REPO must be owner/name, not ${JSON.stringify(repo)}.`);

  const keys: Record<string, string> = {};
  for (const [provider, names] of Object.entries(KEYS)) {
    const key = names.map(value).find(Boolean);
    if (key) keys[provider] = key;
  }

  const listed = value("LIVE_AI_PROVIDERS");
  const providers = listed
    ? listed
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : Object.keys(keys);
  const unknown = providers.filter((id) => !Object.hasOwn(KEYS, id) && !PROGRAMS.includes(id));
  if (unknown.length) {
    const known = [...Object.keys(KEYS), ...PROGRAMS].join(", ");
    throw new Error(`LIVE_AI_PROVIDERS names ${unknown.join(", ")}, which the check doesn't know. It knows ${known}.`);
  }
  if (!providers.length) {
    throw new Error("No AI provider to check. Set an AI provider's API key, or list providers in LIVE_AI_PROVIDERS.");
  }

  const skip = value("LIVE_SKIP_BUILD");
  if (skip !== "" && skip !== "1") throw new Error(`LIVE_SKIP_BUILD must be 1 or unset, not ${JSON.stringify(skip)}.`);

  return { githubToken, repo, providers, keys, skipBuild: skip === "1" };
}
