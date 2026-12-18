import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DesktopImportStatus } from "@/generated/api-types";
import { importWebDatabase } from "@/shell/desktop";

const IMPORT_STATUS = ["desktop-import"] as const;

async function importStatus(): Promise<DesktopImportStatus> {
  const response = await fetch("/api/auth/desktop/import");
  if (!response.ok) throw new Error(`The import's status couldn't be loaded (${response.status}).`);
  return (await response.json()) as DesktopImportStatus;
}

/** Whether the desktop app offers the import, and the import that waits for its account. */
function useImportStatus() {
  return useQuery({ queryKey: IMPORT_STATUS, queryFn: importStatus, retry: false });
}

const NOTE_CLASS = "text-center font-sans text-xs text-muted-foreground";
const ALERT_CLASS =
  "w-full rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-center font-sans text-xs text-destructive";

/**
 * In the desktop app, while no GitHub account owns it: imports the web version's database
 * once, chosen in the system's file dialog, and then says which account must sign in.
 */
export function WebDatabaseImport() {
  const status = useImportStatus();
  const queryClient = useQueryClient();
  const keyField = useId();
  const [aiEncryptionKey, setAiEncryptionKey] = useState("");
  const importing = useMutation({
    mutationFn: () => importWebDatabase(aiEncryptionKey),
    onSuccess: (imported) => {
      // The key is needed only once.
      if (imported) setAiEncryptionKey("");
      return queryClient.invalidateQueries({ queryKey: IMPORT_STATUS });
    },
  });

  if (!status.data?.offered) return null;
  const imported = status.data.imported;
  return (
    <div className="flex w-full flex-col items-center gap-2 border-t border-primary/20 pt-4">
      {imported ? (
        <p role="status" className={NOTE_CLASS}>
          {imported.name
            ? `Imported ${imported.name}'s vault. Sign in with ${imported.name}'s GitHub account to finish.`
            : "Imported a vault. Sign in with its GitHub account to finish."}
        </p>
      ) : (
        <p className={NOTE_CLASS}>
          Moving from RepoVault&apos;s web version? Stop it, then import its database once to keep your vault.
        </p>
      )}
      <label htmlFor={keyField} className="w-full font-sans text-xs text-muted-foreground">
        Its AI_ENCRYPTION_KEY, to keep the saved AI keys (optional)
      </label>
      <input
        id={keyField}
        type="password"
        autoComplete="off"
        value={aiEncryptionKey}
        onChange={(event) => setAiEncryptionKey(event.target.value)}
        className="w-full rounded-md border border-primary/20 bg-background px-3 py-2 font-mono text-xs text-foreground"
      />
      <button
        type="button"
        onClick={() => importing.mutate()}
        disabled={importing.isPending}
        aria-busy={importing.isPending}
        className="rounded-md border border-primary/40 px-4 py-2 font-mono text-xs text-foreground hover:bg-primary/10 disabled:opacity-50"
      >
        Import a web database
      </button>
      {importing.isError && (
        <p role="alert" className={ALERT_CLASS}>
          {importing.error.message}
        </p>
      )}
    </div>
  );
}

/**
 * Deletes an imported vault whose GitHub account hasn't signed in, so that another account
 * can set the app up. Calls `onDiscarded` when it's gone.
 */
export function DiscardImport({ onDiscarded }: { onDiscarded: () => void }) {
  const queryClient = useQueryClient();
  const discarding = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/auth/desktop/import/discard", { method: "POST" });
      // Nothing to discard means that it's gone already.
      if (!response.ok && response.status !== 409) {
        throw new Error("The import couldn't be discarded. Please try again.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: IMPORT_STATUS });
      onDiscarded();
    },
  });
  return (
    <>
      <button
        type="button"
        onClick={() => discarding.mutate()}
        disabled={discarding.isPending}
        aria-busy={discarding.isPending}
        className="rounded-md border border-destructive/40 px-4 py-2 font-mono text-xs text-destructive hover:bg-destructive/10 disabled:opacity-50"
      >
        Discard the import and start fresh
      </button>
      {discarding.isError && (
        <p role="alert" className={ALERT_CLASS}>
          {discarding.error.message}
        </p>
      )}
    </>
  );
}
