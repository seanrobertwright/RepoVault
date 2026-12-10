import type { ReactNode } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

// What the shell shows in place of a page. The root route uses these, and so does
// every page that does not bring its own.

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      {children}
    </div>
  );
}

export function PendingState() {
  return (
    <Centered>
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
        Loading...
      </p>
    </Centered>
  );
}

export function ErrorState() {
  const router = useRouter();
  return (
    <Centered>
      <div role="alert">
        <h1 className="text-2xl font-semibold text-foreground">Something went wrong</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          RepoVault could not load this page. Check that the server is running, then try again.
        </p>
      </div>
      <Button size="lg" onClick={() => void router.invalidate()}>
        Try again
      </Button>
    </Centered>
  );
}

export function NotFoundState() {
  return (
    <Centered>
      <h1 className="text-2xl font-semibold text-foreground">Page not found</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        There is nothing at this address. It may have moved, or the link may be wrong.
      </p>
      <Link to="/" className={buttonVariants({ size: "lg" })}>
        Go to the dashboard
      </Link>
    </Centered>
  );
}
