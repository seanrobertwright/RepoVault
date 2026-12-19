import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAISettings, useCliStatuses } from "@/hooks/use-ai";
import { instanceSettingsQuery } from "@/components/settings/instance-settings-page";
import { Link } from "@/shell/link";
import type { AiSettingsView, CliProviderStatus } from "@/generated/api-types";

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
      <ul className="mt-3 flex flex-col gap-3">
        {cli.statuses?.providers.map((status) => (
          <Step key={status.id} title={labelOf(status)}>
            <p>{status.message}</p>
            {status.command && <code className="font-mono text-xs">{status.command}</code>}
          </Step>
        ))}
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
