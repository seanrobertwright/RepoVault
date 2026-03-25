"use client";

import { LoginButton } from "@/components/auth/login-button";

export function LoginCard() {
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

      {/* Login button */}
      <LoginButton />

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
