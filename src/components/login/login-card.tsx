"use client";

import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { LoginButton } from "@/components/auth/login-button";
import { useDesktopSignIn } from "@/shell/desktop-sign-in";
import { isDesktop } from "@/shell/session";
import { DiscardImport, WebDatabaseImport } from "./web-database-import";

const TOO_LONG = "Signing in took too long. Please try again.";

/** What each error code from signing in means, for the person signing in. */
const SIGN_IN_ERRORS: Record<string, string> = {
  sign_in_expired: TOO_LONG,
  state_mismatch: "That sign-in didn't start on this page, so it was stopped. Please try again.",
  github_declined: "Sign-in was cancelled on GitHub.",
  github_failed: "GitHub didn't finish signing you in. Please try again.",
  not_allowed: "This GitHub account isn't allowed to sign in to this RepoVault.",
  // Only the desktop app gives these.
  not_owner: "This RepoVault belongs to another GitHub account. Sign in with the account that set it up.",
  not_imported_account:
    "This RepoVault holds an imported vault, so only its GitHub account can sign in. Sign in with that account, or discard the import and start fresh.",
  port_unavailable: "RepoVault couldn't open a port on this computer for GitHub to come back to.",
  browser_unavailable: "RepoVault couldn't open your browser.",
  github_app_missing: "This build of RepoVault can't sign in, because it was built without its GitHub app.",
  sign_in_code_invalid: TOO_LONG,
};

function signInError(code: string | undefined): string | null {
  if (!code) return null;
  return Object.hasOwn(SIGN_IN_ERRORS, code)
    ? SIGN_IN_ERRORS[code]
    : "Signing in failed. Please try again.";
}

const ALERT_CLASS =
  "w-full rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-center font-sans text-xs text-destructive";

/** Signs in through the system browser, and explains a failure with a way to try again. */
function DesktopSignIn({ page }: { page: string }) {
  const { state, start } = useDesktopSignIn(page);
  // The failed sign-in whose import was discarded since.
  const [discardedAfter, setDiscardedAfter] = useState<typeof state | null>(null);
  if (state.step === "failed") {
    const discarded = discardedAfter === state;
    return (
      <>
        {discarded ? (
          <p role="status" className="text-center font-sans text-xs text-muted-foreground">
            The import was discarded. Sign in to set RepoVault up afresh.
          </p>
        ) : (
          <p role="alert" className={ALERT_CLASS}>
            {signInError(state.error)}
          </p>
        )}
        {state.error === "not_imported_account" && !discarded && (
          <DiscardImport onDiscarded={() => setDiscardedAfter(state)} />
        )}
        <LoginButton onClick={() => void start()} label="Try again" />
      </>
    );
  }
  return (
    <>
      {state.step !== "idle" && (
        <p role="status" className="text-center font-sans text-xs text-muted-foreground">
          Finish signing in in your browser.
        </p>
      )}
      <LoginButton onClick={() => void start()} loading={state.step !== "idle"} />
    </>
  );
}

export function LoginCard() {
  const { error, callbackUrl } = useSearch({ strict: false }) as { error?: string; callbackUrl?: string };
  const message = signInError(error);
  return (
    <div className="group/card flex w-full max-w-sm flex-col items-center gap-6 rounded-xl border border-primary/20 bg-secondary p-8 shadow-[var(--glow-muted)] transition-colors duration-300 hover:border-primary/40">
      {/* Heading */}
      <div className="flex flex-col items-center gap-2">
        <h2 className="font-heading text-lg font-semibold text-foreground">
          Access the Vault
        </h2>
        <p className="text-center font-sans text-xs text-muted-foreground">
          Connect your GitHub account to import and manage your starred and
          forked repositories
        </p>
      </div>

      {/* Gradient divider */}
      <div className="h-px w-full bg-gradient-to-r from-transparent via-primary/30 to-transparent" />

      {message && (
        <p role="alert" className={ALERT_CLASS}>
          {message}
        </p>
      )}

      {/* Login button */}
      {isDesktop() ? <DesktopSignIn page={callbackUrl ?? "/"} /> : <LoginButton />}
      {isDesktop() && <WebDatabaseImport />}

      {/* Security info */}
      <div className="flex flex-col items-center gap-1">
        <p className="font-mono text-[10px] text-muted-foreground/60">
          read:user &middot; repo scopes
        </p>
        <div className="flex items-center gap-1.5">
          <div className="h-1.5 w-1.5 rounded-full bg-chart-5 shadow-[var(--glow-muted)]" />
          <span className="font-mono text-[10px] text-chart-5/80">
            Secure OAuth 2.0
          </span>
        </div>
      </div>

      {/* Flavor text */}
      <div className="flex items-center gap-2 text-muted-foreground/30">
        <div className="h-px w-16 bg-gradient-to-r from-transparent to-primary/20" />
        <span className="font-mono text-[10px]">
          NET::VAULT_ACCESS // SECURE_HANDSHAKE
        </span>
        <div className="h-px w-16 bg-gradient-to-l from-transparent to-primary/20" />
      </div>
    </div>
  );
}
