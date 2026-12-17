import { TriangleAlert } from "lucide-react";
import { signInAddress, useSession } from "@/shell/session";

/**
 * Shown when GitHub has refused the user's token. Everything RepoVault keeps still
 * works; what needs GitHub works again once the user signs in with GitHub again.
 */
export function GitHubReauthBanner() {
  const { data } = useSession();
  if (!data?.githubReauthRequired) return null;
  return (
    <div
      role="alert"
      className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm lg:mx-8"
    >
      <TriangleAlert className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
      <p className="flex-1 text-foreground">
        GitHub no longer accepts RepoVault&apos;s access to your account. Your saved repos, tags
        and notes are still here. Sign in with GitHub again to use what needs GitHub.
      </p>
      <a
        href={signInAddress()}
        className="rounded-md bg-primary px-3 py-1.5 font-mono text-xs font-semibold text-primary-foreground hover:brightness-110"
      >
        Sign in with GitHub again
      </a>
    </div>
  );
}
