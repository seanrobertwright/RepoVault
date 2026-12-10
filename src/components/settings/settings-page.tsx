import { SettingsClient } from "./settings-client";

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-semibold text-foreground tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-muted-foreground mt-2">
          Configure your RepoVault experience and AI integrations.
        </p>
      </div>

      <SettingsClient />
    </div>
  );
}
