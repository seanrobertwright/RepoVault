import type { AiSettingsView, CliStatuses } from "@/generated/api-types";

/** The provider id a user has when they have chosen no AI provider. */
export const NO_PROVIDER = "none";
/** The `claude` program, which can classify commits whatever provider the user chose. */
export const CLAUDE_CLI = "claude-cli";
/** The Anthropic API-key provider, the other way commits can be classified. */
export const ANTHROPIC = "anthropic";

/** The provider the user chose, unless it is "none" or the server doesn't offer it. */
function chosenProvider(settings: AiSettingsView) {
  const chosen = settings.availableProviders.find((p) => p.id === settings.provider);
  return chosen && chosen.id !== NO_PROVIDER ? chosen : undefined;
}

/** Whether the program behind a command-line provider is ready to answer. */
export const cliReady = (statuses: CliStatuses | undefined, id: string) =>
  statuses?.providers.some((status) => status.id === id && status.state === "ready") ?? false;

/** The user's chosen provider can answer: it has what it needs, and its program is ready. */
export function aiReady(settings: AiSettingsView | undefined, statuses: CliStatuses | undefined) {
  const chosen = settings && chosenProvider(settings);
  if (!chosen || !settings.isConfigured) return false;
  return !chosen.isCliProvider || cliReady(statuses, chosen.id);
}

/**
 * Commits are classified by Claude Haiku whatever provider the user chose, through the
 * `claude` program or an Anthropic API key.
 */
export function classificationReady(settings: AiSettingsView | undefined, statuses: CliStatuses | undefined) {
  return (
    cliReady(statuses, CLAUDE_CLI) || (settings?.provider === ANTHROPIC && settings.isConfigured)
  );
}

/** The user's chosen provider answers through an API, and has the key it needs. */
export function hasApiKeyProvider(settings: AiSettingsView) {
  const chosen = chosenProvider(settings);
  return !!chosen && !chosen.isCliProvider && settings.isConfigured;
}
