import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, X } from "lucide-react";
import { useSession } from "@/shell/session";
import { useAISettings, useCliStatuses } from "@/hooks/use-ai";
import { instanceSettingsQuery } from "@/components/settings/instance-settings-page";
import { Link } from "@/shell/link";
import type { AiSettingsView, CliProviderStatus, CliStatuses } from "@/generated/api-types";

/** Where this browser remembers that a user dismissed the checklist. */
const dismissedKey = (userId: string) => `repovault.getSetUp.dismissed.${userId}`;

function readDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(dismissedKey(userId)) === "true";
  } catch {
    return false;
  }
}

/**
 * The "Get set up" checklist on the dashboard: which optional features are off, and how
 * to turn them on. Each signed-in user can dismiss it, and it stays dismissed for them in
 * this browser or app.
 */
export function GetSetUp({ onDismissed }: { onDismissed: () => void }) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  // The user the dismissal was read for, so another user signing in reads their own.
  const [dismissed, setDismissed] = useState<{ userId: string; value: boolean } | null>(null);
  if (!userId) return null;
  const isDismissed = dismissed?.userId === userId ? dismissed.value : readDismissed(userId);
  if (isDismissed) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissedKey(userId), "true");
    } catch {
      // localStorage unavailable: it stays dismissed until the page closes.
    }
    setDismissed({ userId, value: true });
    // The button that had focus is gone, so hand focus to what replaces it.
    onDismissed();
  };
  return <Checklist onDismiss={dismiss} />;
}

/**
 * The checklist itself. It reads only what the settings pages read, so a step done there
 * shows as done here.
 */
function Checklist({ onDismiss }: { onDismiss: () => void }) {
  const headingId = useId();
  const { data: settings } = useAISettings();
  const cli = useCliStatuses();
  const { data: instance } = useQuery(instanceSettingsQuery);

  const labelOf = (status: CliProviderStatus) =>
    settings?.availableProviders.find((p) => p.id === status.id)?.label ?? status.id;

  return (
    <section aria-labelledby={headingId} className="mb-6 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-lg font-semibold text-foreground">
          Get set up
        </h2>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss the Get set up checklist"
          className="rounded-md p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {settings && (
        <div role="status" className="mt-2 flex flex-col gap-1 text-sm">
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
        <Step title="Add an API key" done={settings ? hasApiKeyProvider(settings) : undefined}>
          <Link href="/settings/ai" className="text-primary underline">
            Open AI settings
          </Link>
        </Step>
        <Step title="Add a web search address" done={instance ? !!instance.searxngUrl.value : undefined}>
          {instance?.readOnly && <p>{instance.readOnly.message}</p>}
          <Link href="/settings/instance" className="text-primary underline">
            Open instance settings
          </Link>
        </Step>
      </ul>
      {cli.failed && !cli.statuses && (
        <p className="mt-3 text-sm text-muted-foreground">The AI command-line tools can&apos;t be checked.</p>
      )}
      <button
        type="button"
        onClick={cli.refresh}
        disabled={cli.refreshing}
        className="mt-3 inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
      >
        <RefreshCw className={`size-4 ${cli.refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
        Check the command-line tools again
      </button>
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
