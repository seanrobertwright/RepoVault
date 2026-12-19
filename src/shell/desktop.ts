import type { ErrorBody, ImportedVault } from "@/generated/api-types";

declare global {
  interface Window {
    /** Only in the desktop app. */
    __TAURI_INTERNALS__?: {
      invoke: (command: string, args: Record<string, unknown>) => Promise<unknown>;
      /** Registers a function that the app can call, such as a channel's. Returns its ID. */
      transformCallback: (callback: (data: never) => void) => number;
      unregisterCallback: (id: number) => void;
    };
  }
}

const COULD_NOT_SAVE = "The file couldn't be saved.";

/**
 * In the desktop app, saves files that links download from the API with the app's own
 * command, because the window can't receive large ones. Returns a function that stops it.
 */
export function saveApiDownloads() {
  const tauri = window.__TAURI_INTERNALS__;
  if (!tauri) return () => {};

  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>("a[download]");
    if (link?.origin !== window.location.origin || !link.pathname.startsWith("/api/")) return;
    event.preventDefault();
    tauri
      .invoke("save_response", { address: link.pathname + link.search })
      .catch((failure: Partial<ErrorBody> | undefined) => window.alert(failure?.error ?? COULD_NOT_SAVE));
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}

/**
 * In the desktop app, asks the user for the web version's database in the system's file
 * dialog, and imports it. `aiEncryptionKey` is the web version's `AI_ENCRYPTION_KEY`, which
 * keeps the saved AI keys. Resolves to the imported user, or `null` if the dialog was
 * closed. Rejects with the reason a file was refused.
 */
export async function importWebDatabase(aiEncryptionKey: string): Promise<ImportedVault | null> {
  const tauri = window.__TAURI_INTERNALS__;
  if (!tauri) throw new Error("Only the desktop app can import a database.");
  try {
    const imported = await tauri.invoke("import_database", { aiEncryptionKey: aiEncryptionKey || null });
    return (imported as ImportedVault | null) ?? null;
  } catch (failure) {
    const error = (failure as Partial<ErrorBody> | undefined)?.error;
    throw new Error(typeof error === "string" ? error : "The database couldn't be imported.");
  }
}

/** The update settings that the desktop app keeps. */
export interface UpdateSettings {
  /** Whether the app checks by itself, shortly after it starts and once a day. */
  automatic: boolean;
  /** Whether this build knows where updates come from. A development build doesn't. */
  canUpdate: boolean;
}

/** What a check found. The notes are plain text, to be shown as text. */
export type UpdateCheck = { state: "upToDate" } | { state: "available"; version: string; notes: string };

/** What **Update and restart** did. When the installer runs, the app ends. */
export type Installing = { outcome: "keptWorking" } | { outcome: "installing" };

/** Calls one of the desktop app's update commands. Rejects with the app's reason. */
async function updateCommand<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const tauri = window.__TAURI_INTERNALS__;
  if (!tauri) throw new Error("Only the desktop app can update itself.");
  try {
    return (await tauri.invoke(command, args)) as T;
  } catch (failure) {
    const error = (failure as Partial<ErrorBody> | undefined)?.error;
    throw new Error(typeof error === "string" ? error : "Updating didn't work.");
  }
}

export const updateSettings = () => updateCommand<UpdateSettings>("update_settings");

export const setAutomaticUpdates = (automatic: boolean) =>
  updateCommand<UpdateSettings>("set_automatic_updates", { automatic });

/** Looks for a new version now. Downloads nothing. */
export const checkForUpdate = () => updateCommand<UpdateCheck>("check_for_update");

/**
 * Installs the update that the last check found. The app says first what work still runs,
 * and the user may keep working.
 */
export const installUpdate = () => updateCommand<Installing>("install_update");
