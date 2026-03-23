import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { LoginButton } from "@/components/auth/login-button";

export default async function LoginPage() {
  const session = await auth();

  if (session) {
    redirect("/");
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background">
      {/* Ambient background glow effects */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 top-1/4 h-80 w-80 rounded-full bg-destructive//5 blur-[120px]" />
        <div className="absolute -right-40 bottom-1/4 h-80 w-80 rounded-full bg-primary//5 blur-[120px]" />
        <div className="absolute left-1/2 top-0 h-60 w-60 -translate-x-1/2 rounded-full bg-ring//5 blur-[100px]" />
      </div>

      <div className="relative z-10 flex flex-col items-center gap-8">
        {/* Logo / Title */}
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-destructive/40 bg-card shadow-[var(--glow-muted)]">
              <svg
                className="h-7 w-7 text-destructive"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125"
                />
              </svg>
            </div>
            <h1 className="font-mono text-3xl font-bold tracking-tight text-foreground">
              Repo<span className="text-destructive">Vault</span>
            </h1>
          </div>
          <p className="max-w-sm text-center font-mono text-sm text-muted-foreground">
            Your GitHub repository dashboard — organized, tracked, and searchable
          </p>
        </div>

        {/* Login card */}
        <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-xl border border-destructive/20 bg-secondary p-8 shadow-[0_0_40px_rgba(0,0,0,0.4)]">
          <div className="flex flex-col items-center gap-2">
            <h2 className="font-mono text-lg font-semibold text-foreground">
              Access the Vault
            </h2>
            <p className="text-center font-mono text-xs text-muted-foreground">
              Connect your GitHub account to import and manage your starred and
              forked repositories
            </p>
          </div>

          <div className="h-px w-full bg-gradient-to-r from-transparent via-destructive/30 to-transparent" />

          <LoginButton />

          <div className="flex flex-col items-center gap-1">
            <p className="font-mono text-[10px] text-muted-foreground/60">
              Requires read:user and repo scopes
            </p>
            <div className="flex items-center gap-1.5">
              <div className="h-1.5 w-1.5 rounded-full bg-chart-5 shadow-[var(--glow-muted)]" />
              <span className="font-mono text-[10px] text-chart-5/80">
                Secure OAuth 2.0
              </span>
            </div>
          </div>
        </div>

        {/* Decorative grid lines */}
        <div className="mt-4 flex items-center gap-2 text-muted-foreground/30">
          <div className="h-px w-16 bg-gradient-to-r from-transparent to-destructive/20" />
          <span className="font-mono text-[10px]">SYS::AUTH_GATE_v1</span>
          <div className="h-px w-16 bg-gradient-to-l from-transparent to-primary/20" />
        </div>
      </div>
    </div>
  );
}
