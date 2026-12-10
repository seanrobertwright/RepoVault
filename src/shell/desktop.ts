import type { ErrorBody } from "@/generated/api-types";

declare global {
  interface Window {
    /** Only in the desktop app. */
    __TAURI_INTERNALS__?: {
      invoke: (command: string, args: Record<string, unknown>) => Promise<unknown>;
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
