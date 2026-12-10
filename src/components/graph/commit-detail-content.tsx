"use client";

import * as React from "react";
import { Link } from "@/shell/link";
import { Check, Copy } from "lucide-react";
import { useCommitDetail } from "@/hooks/use-commit-detail";
import { useTimer } from "@/hooks/use-timer";
import { codeHref } from "@/lib/repo-code-address";
import { badgeColorForType } from "./commit-drawer-data";

/** Parsed classification for the active commit (DRAWER-03/07). */
export interface DrawerClassification {
  types: string[];
  domains: string[];
  explanation: string | null;
}

export interface CommitDetailContentProps {
  owner: string;
  name: string;
  /** The active full sha (always set when this renders). */
  sha: string;
  classification: DrawerClassification | null;
  aiExplanationsEnabled: boolean;
  parents: string[];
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
      style={{ borderColor: `${color}40`, color, backgroundColor: `${color}10` }}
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
 * The commit-detail body (DRAWER-02/03/04/07/09) shared by BOTH presentations
 * (24-12): the narrow-screen slide-in {@link CommitDrawer} `Sheet` and the
 * wide-screen docked {@link CommitDetailDock} rail. Presentation-agnostic — it
 * owns the `useCommitDetail` fetch + copy-SHA affordance, but no container chrome.
 *
 * Text safety (T-24-06-02): EVERY third-party string — commit message, author /
 * committer names, parent shas, domain names, the AI explanation, and file paths
 * — renders as an escaped React text child. No raw-HTML sink anywhere.
 */
export function CommitDetailContent({
  owner,
  name,
  sha,
  classification,
  aiExplanationsEnabled,
  parents,
  onSelectSha,
}: CommitDetailContentProps) {
  const detail = useCommitDetail(owner, name, sha);
  // Keeps which commit was copied, so opening another one resets the button.
  const [copiedSha, setCopiedSha] = React.useState<string | null>(null);
  const copied = copiedSha === sha;
  const startCopiedTimer = useTimer();

  const copySha = React.useCallback(() => {
    void navigator.clipboard?.writeText(sha);
    setCopiedSha(sha);
    startCopiedTimer(() => setCopiedSha(null), 1500);
  }, [sha, startCopiedTimer]);

  const message = detail.data?.message ?? "";
  const subject = message.split("\n")[0] || "Commit";
  const showExplanation =
    aiExplanationsEnabled && !!classification?.explanation;

  return (
    <div className="flex flex-col">
      {/* 1. Header: subject + full sha + copy-SHA (DRAWER-04) */}
      <div className="flex flex-col gap-1 border-b border-border px-4 pb-4">
        <h2 className="text-base font-semibold leading-tight text-foreground">
          {subject}
        </h2>
        <p className="break-all font-mono text-[13px] text-muted-foreground">
          {sha}
        </p>
        <button
          type="button"
          onClick={copySha}
          className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy SHA"}
        </button>
      </div>

      <div className="flex flex-col gap-6 px-4 pb-8 pt-4">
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
            <p className="text-sm text-muted-foreground">Loading changed files…</p>
          ) : detail.isError ? (
            <p className="text-sm text-muted-foreground">
              Couldn&apos;t load changed files for this commit.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {detail.data?.files.map((file) => (
                <li key={file.filename}>
                  <Link
                    href={codeHref("blob", { owner, repo: name, branch: sha, path: file.filename })}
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
    </div>
  );
}
