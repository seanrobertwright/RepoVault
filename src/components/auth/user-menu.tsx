"use client";

import { useSession, signOut } from "next-auth/react";
import Image from "next/image";
import { useState } from "react";

export function UserMenu() {
  const { data: session, status } = useSession();
  const [isOpen, setIsOpen] = useState(false);

  if (status === "loading") {
    return (
      <div className="h-9 w-9 animate-pulse rounded-full border border-destructive/30 bg-card" />
    );
  }

  if (!session?.user) {
    return null;
  }

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-card px-3 py-1.5 transition-all duration-300 hover:border-primary/50 hover:shadow-[var(--glow-muted)]"
      >
        {session.user.image ? (
          <Image
            src={session.user.image}
            alt={session.user.name || "User avatar"}
            width={28}
            height={28}
            className="rounded-full border border-primary/40"
          />
        ) : (
          <div className="flex h-7 w-7 items-center justify-center rounded-full border border-primary/40 bg-background text-xs font-bold text-primary">
            {session.user.name?.charAt(0)?.toUpperCase() || "?"}
          </div>
        )}
        <span className="max-w-[120px] truncate font-mono text-sm text-foreground">
          {session.user.name}
        </span>
        <svg
          className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <>
          <div
            role="presentation"
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-lg border border-destructive/30 bg-secondary shadow-[0_0_30px_rgba(0,0,0,0.5)]">
            <div className="border-b border-destructive/10 px-4 py-3">
              <p className="font-mono text-sm font-semibold text-foreground">
                {session.user.name}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                {session.user.email}
              </p>
            </div>
            <div className="py-1">
              <button
                onClick={() => {
                  setIsOpen(false);
                  signOut({ callbackUrl: "/login" });
                }}
                className="flex w-full items-center gap-2 px-4 py-2 font-mono text-sm text-destructive transition-colors hover:bg-destructive/10"
              >
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                  />
                </svg>
                Sign out
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
