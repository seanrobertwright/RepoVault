import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAISettings, useCliStatuses } from "@/hooks/use-ai";
import { instanceSettingsQuery } from "@/components/settings/instance-settings-page";
import { Link } from "@/shell/link";
import type { AiSettingsView, CliProviderStatus, CliStatuses } from "@/generated/api-types";

/**
 * The "Get set up" checklist on the dashboard: which optional features are off, and how
 * to turn them on. It reads only what the settings pages read, so a step done there shows
 * as done here.
 */
export function GetSetUp() {
  const headingId = useId();
  const { data: settings } = useAISettings();
  const cli = useCliStatuses();
  const { data: instance } = useQuery(instanceSettingsQuery);

  const labelOf = (status: CliProviderStatus) =>
    settings?.availableProviders.find((p) => p.id === status.id)?.label ?? status.id;

  return (
    <section aria-labelledby={headingId} className="mb-6 rounded-xl border border-border bg-card p-4">
      <h2 id={headingId} className="text-lg font-semibold text-foreground">
        Get set up
      </h2>
      {settings && (
        <div className="mt-2 flex flex-col gap-1 text-sm">
          <p>
            {aiReady(settings, cli.statuses)
              ? "AI features are on."
              : "AI features are off until a provider is ready."}
          </p>
          <p>
            {classificationReady(settings, cli.statuses)
              ? "Commit classification is on."
              : "Commit classification is off until claude is ready or an Anthropic API key is saved."}
          </p>
        </div>
      )}
      <ul className="mt-3 flex flex-col gap-3">
        {cli.statuses?.providers.map((status) => (
          <Step key={status.id} title={labelOf(status)} done={status.state === "ready"}>
            <p>{status.message}</p>
            {status.command && <code className="font-mono text-xs">{status.command}</code>}
          </Step>
        ))}
        <li>
          <button
            type="button"
            onClick={cli.refresh}
            disabled={cli.refreshing}
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Check the command-line tools again
          </button>
        </li>
        <Step title="Add an API key" done={settings ? hasApiKeyProvider(settings) : undefined}>
          <Link href="/settings/ai" className="text-primary underline">
            Open AI settings
          </Link>
        </Step>
        <Step title="Add a web search address" done={instance ? !!instance.searxngUrl.value : undefined}>
          <Link href="/settings/instance" className="text-primary underline">
            Open instance settings
          </Link>
        </Step>
      </ul>
    </section>
  );
}

const isReady = (statuses: CliStatuses | undefined, id: string) =>
  statuses?.providers.some((status) => status.id === id && status.state === "ready") ?? false;

/** The user's chosen provider can answer: it has what it needs, and its program is ready. */
function aiReady(settings: AiSettingsView, statuses: CliStatuses | undefined) {
  const chosen = settings.availableProviders.find((p) => p.id === settings.provider);
  if (!chosen || chosen.id === "none" || !settings.isConfigured) return false;
  return !chosen.isCliProvider || isReady(statuses, chosen.id);
}

/**
 * Commits are classified by Claude Haiku whatever provider the user chose, through the
 * `claude` program or an Anthropic API key.
 */
function classificationReady(settings: AiSettingsView, statuses: CliStatuses | undefined) {
  return isReady(statuses, "claude-cli") || (settings.provider === "anthropic" && settings.isConfigured);
}

/** The user's chosen provider answers through an API, and has the key it needs. */
function hasApiKeyProvider(settings: AiSettingsView) {
  const chosen = settings.availableProviders.find((p) => p.id === settings.provider);
  return !!chosen && chosen.id !== "none" && !chosen.isCliProvider && settings.isConfigured;
}

function Step({ title, done, children }: { title: string; done?: boolean; children: ReactNode }) {
  const titleId = useId();
  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-1 text-sm text-muted-foreground">
      <span className="flex items-center gap-2">
        <span id={titleId} className="font-medium text-foreground">
          {title}
        </span>
        {done !== undefined && <span>{done ? "Done" : "To do"}</span>}
      </span>
      {children}
    </li>
  );
}
