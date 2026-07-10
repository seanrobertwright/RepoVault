"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCommitDetail } from "@/hooks/use-commit-detail";
import { badgeColorForType } from "./commit-drawer-data";

/** Parsed classification for the active commit (DRAWER-03/07). */
export interface DrawerClassification {
  types: string[];
  domains: string[];
  explanation: string | null;
}

export interface CommitDrawerProps {
  owner: string;
  name: string;
  /** The active full sha (from the url-state resolve), or null when closed. */
  sha: string | null;
  classification: DrawerClassification | null;
  aiExplanationsEnabled: boolean;
  parents: string[];
  onOpenChange: (open: boolean) => void;
  onSelectSha: (sha: string) => void;
}

const ADDITIONS_COLOR = "#22c55e";
const DELETIONS_COLOR = "#ef4444";

/** Uppercase 12/600 muted section label (UI-SPEC typography). */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </div>
  );
}

/** Semantic type badge — fixed color (D-13), filter-chips pill idiom. */
function TypeBadge({ type }: { type: string }) {
  const color = badgeColorForType(type);
  return (
    <span
      className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs"
      style={{
        borderColor: `${color}40`,
        color,
        backgroundColor: `${color}10`,
      }}
    >
      {type}
    </span>
  );
}

/** Domain badge — uniform muted treatment, subordinate to the type badge. */
function DomainBadge({ domain }: { domain: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
      {domain}
    </span>
  );
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

/**
 * Slide-in commit detail drawer (DRAWER-01..05, 07, 09).
 *
 * Composes the in-repo `sheet.tsx` (Radix Dialog `side="right"` — Esc + focus-trap
 * are native, satisfying DRAWER-05) and the existing `useCommitDetail` hook (no new
 * drawer block, no new fetch path). Renders the 7 UI-SPEC sections.
 *
 * Text safety (T-24-06-02): EVERY third-party string — commit message, author /
 * committer names, parent shas, domain names, the AI explanation, and file paths —
 * is rendered as a React text child (auto-escaped). No raw-HTML sink is used
 * anywhere in this component.
 */
export function CommitDrawer({
  owner,
  name,
  sha,
  classification,
  aiExplanationsEnabled,
  parents,
  onOpenChange,
  onSelectSha,
}: CommitDrawerProps) {
  const detail = useCommitDetail(owner, name, sha);
  const [copied, setCopied] = React.useState(false);

  // Reset the copy affordance whenever a different commit opens.
  React.useEffect(() => {
    setCopied(false);
  }, [sha]);

  const copySha = React.useCallback(() => {
    if (!sha) return;
    void navigator.clipboard?.writeText(sha);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }, [sha]);

  const message = detail.data?.message ?? "";
  const subject = message.split("\n")[0] || "Commit";
  const showExplanation =
    aiExplanationsEnabled && !!classification?.explanation;

  return (
    <Sheet
      open={!!sha}
      onOpenChange={(open) => {
        if (!open) onOpenChange(false);
      }}
    >
      {sha && (
        <SheetContent
          side="right"
          className="sm:max-w-xl overflow-y-auto"
          data-testid="commit-drawer"
        >
          {/* 1. Header: subject + full sha + copy-SHA (DRAWER-04) */}
          <SheetHeader>
            <SheetTitle className="text-base leading-tight">{subject}</SheetTitle>
            <SheetDescription className="font-mono text-[13px] break-all">
              {sha}
            </SheetDescription>
            <button
              type="button"
              onClick={copySha}
              className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copied ? (
                <Check className="size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {copied ? "Copied" : "Copy SHA"}
            </button>
          </SheetHeader>

          <div className="flex flex-col gap-6 px-4 pb-8">
            {/* Full commit message (DRAWER-02) — escaped, line breaks preserved */}
            {message && (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {message}
              </p>
            )}

            {/* 2. Badges row (DRAWER-03) */}
            {classification &&
              (classification.types.length > 0 ||
                classification.domains.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {classification.types.map((t) => (
                    <TypeBadge key={`t-${t}`} type={t} />
                  ))}
                  {classification.domains.map((d) => (
                    <DomainBadge key={`d-${d}`} domain={d} />
                  ))}
                </div>
              )}

            {/* 3. AI explanation (DRAWER-07) — gated */}
            {showExplanation && (
              <div className="flex flex-col gap-1.5">
                <SectionLabel>AI explanation</SectionLabel>
                <p className="text-sm leading-relaxed text-foreground">
                  {classification!.explanation}
                </p>
              </div>
            )}

            {/* 4. Metadata */}
            <div className="flex flex-col gap-1.5">
              <SectionLabel>Author</SectionLabel>
              <div className="text-sm text-foreground">
                {detail.data?.author.name ?? "—"}
                <span className="ml-2 text-muted-foreground">
                  {formatDate(detail.data?.author.date)}
                </span>
              </div>
              <SectionLabel>Committer</SectionLabel>
              <div className="text-sm text-foreground">
                {detail.data?.committer.name ?? "—"}
                <span className="ml-2 text-muted-foreground">
                  {formatDate(detail.data?.committer.date)}
                </span>
              </div>
            </div>

            {/* 5. Parents (DRAWER-02) — each opens that commit */}
            {parents.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <SectionLabel>Parents</SectionLabel>
                <div className="flex flex-col gap-1">
                  {parents.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onSelectSha(p)}
                      className="w-fit font-mono text-[13px] text-foreground hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 6. Stats (DRAWER-02) */}
            {detail.data?.stats && (
              <div className="flex items-center gap-4 text-sm">
                <span style={{ color: ADDITIONS_COLOR }}>
                  +{detail.data.stats.additions}
                </span>
                <span style={{ color: DELETIONS_COLOR }}>
                  −{detail.data.stats.deletions}
                </span>
                <span className="text-muted-foreground">
                  {detail.data.files.length} file
                  {detail.data.files.length === 1 ? "" : "s"} changed
                </span>
              </div>
            )}

            {/* 7. Changed files (DRAWER-02/09) — link to the v1.1 blob viewer */}
            <div className="flex flex-col gap-1.5">
              <SectionLabel>Changed files</SectionLabel>
              {detail.isLoading ? (
                <p className="text-sm text-muted-foreground">
                  Loading changed files…
                </p>
              ) : detail.isError ? (
                <p className="text-sm text-muted-foreground">
                  Couldn&apos;t load changed files for this commit.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detail.data?.files.map((file) => (
                    <li key={file.filename}>
                      <Link
                        href={`/${owner}/${name}/blob/${sha}/${file.filename}`}
                        className="block truncate font-mono text-[13px] text-foreground hover:text-primary"
                      >
                        {file.filename}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </SheetContent>
      )}
    </Sheet>
  );
}
