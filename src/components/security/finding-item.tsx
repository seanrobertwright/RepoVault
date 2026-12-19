"use client";

import { useId, useState } from "react";
import { Lightbulb, MessageSquare, ChevronDown } from "lucide-react";
import { useReviewFinding } from "@/hooks/use-security-reports";
import { formatDate } from "@/lib/format";
import { FINDING_STATUSES, MAX_REVIEW_NOTE_LENGTH } from "@/lib/security/types";
import type { Finding, FindingStatus } from "@/lib/security/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const severityColors: Record<Finding["severity"], string> = {
  critical: "bg-red-600 text-white border-red-600",
  high: "bg-orange-500 text-white border-orange-500",
  medium: "bg-yellow-500 text-black border-yellow-500",
  low: "bg-green-600 text-white border-green-600",
  info: "bg-blue-500 text-white border-blue-500",
};

const statusLabels: Record<FindingStatus, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  dismissed: "Dismissed",
};

function highlightLine(snippet: string, targetLine?: number): React.ReactNode {
  if (!snippet) return null;

  const lines = snippet.split("\n");

  return (
    <div className="overflow-x-auto rounded-md bg-zinc-950 text-sm font-mono">
      {lines.map((line, idx) => {
        const lineNum = targetLine
          ? targetLine - Math.floor(lines.length / 2) + idx
          : idx + 1;
        const isOffending = targetLine ? lineNum === targetLine : false;

        return (
          <div
            key={idx}
            className={`flex ${isOffending ? "bg-red-900/40 border-l-2 border-red-500" : ""}`}
          >
            <span className="select-none w-12 text-right pr-3 text-zinc-500 shrink-0 py-0.5">
              {lineNum}
            </span>
            <span className="py-0.5 pr-4 text-zinc-200 whitespace-pre">
              {line}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface FindingItemProps {
  finding: Finding;
  findingIndex: number;
  reportId: string;
}

export function FindingItem({ finding, findingIndex, reportId }: FindingItemProps) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState(finding.reviewNote || "");
  /** The status to save together with the note in the editor. */
  const [pendingStatus, setPendingStatus] = useState<FindingStatus | null>(null);
  const noteEditorId = useId();
  const review = useReviewFinding(reportId);
  const saving = review.isPending;

  const isDismissed = finding.status === "dismissed";
  const currentStatus = finding.status || "open";

  function closeNote(savedNote = "") {
    setNoteOpen(false);
    setNoteText(savedNote);
    setPendingStatus(null);
  }

  // If saving fails, the editor stays open with what the user typed.
  function save(status: FindingStatus, reviewNote: string) {
    review.mutate(
      { index: findingIndex, status, reviewNote: reviewNote.trim() },
      { onSuccess: ({ finding: saved }) => closeNote(saved.reviewNote ?? "") },
    );
  }

  function updateStatus(newStatus: FindingStatus) {
    const note = noteOpen ? noteText : finding.reviewNote || "";

    // If dismissing, require a note — open note field and remember the intended status
    if (newStatus === "dismissed" && !note.trim()) {
      setPendingStatus("dismissed");
      setNoteOpen(true);
      return;
    }

    setPendingStatus(noteOpen ? newStatus : null);
    save(newStatus, note);
  }

  function saveNote() {
    // Determine the correct status: use pendingStatus if set (from dismiss flow),
    // otherwise auto-upgrade "open" to "acknowledged" when adding a note
    save(pendingStatus ?? (currentStatus === "open" && noteText.trim() ? "acknowledged" : currentStatus), noteText);
  }

  function cancelNote() {
    closeNote(finding.reviewNote);
    review.reset();
  }

  const noteButtonLabel = finding.reviewNote ? "Edit note" : "Add note";

  return (
    <div className={`border rounded-lg p-4 space-y-3 bg-card transition-opacity min-w-0 overflow-hidden ${isDismissed ? "opacity-50" : ""}`}>
      {/* Header: severity badge + message + review controls */}
      <div className="flex items-start gap-3">
        <Badge className={`${severityColors[finding.severity]} capitalize text-xs ${isDismissed ? "line-through" : ""}`}>
          {finding.severity}
        </Badge>
        <p className={`text-sm text-foreground leading-relaxed flex-1 ${isDismissed ? "line-through text-muted-foreground" : ""}`}>
          {finding.message}
        </p>

        {/* Review controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Note button */}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            title={noteButtonLabel}
            aria-label={noteButtonLabel}
            aria-expanded={noteOpen}
            aria-controls={noteOpen ? noteEditorId : undefined}
            onClick={() => setNoteOpen(!noteOpen)}
          >
            <MessageSquare className={`h-3.5 w-3.5 ${finding.reviewNote ? "text-primary" : "text-muted-foreground"}`} />
          </Button>

          {/* Status dropdown */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs gap-1 px-2"
                aria-label={`Review status: ${statusLabels[currentStatus]}`}
                disabled={saving}
              >
                {statusLabels[currentStatus]}
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[140px] px-0 py-1 shadow-lg">
              <DropdownMenuRadioGroup value={currentStatus}>
                {FINDING_STATUSES.map((s) => (
                  <DropdownMenuRadioItem
                    key={s}
                    value={s}
                    onSelect={() => updateStatus(s)}
                    // The current status is bold instead of marked with a dot.
                    className={`rounded-none px-3 text-xs [&>span]:hidden ${s === currentStatus ? "font-semibold text-primary" : ""}`}
                  >
                    {statusLabels[s]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {review.isError && (
        <p role="alert" className="text-sm text-destructive">
          Your review was not saved: {review.error.message}
        </p>
      )}

      {/* Auto-dismiss notice */}
      {finding.dismissedFrom === "auto" && (
        <div className="text-xs text-muted-foreground bg-muted/50 rounded-md px-3 py-2">
          Auto-dismissed — previously reviewed
          {finding.reviewedAt && ` on ${formatDate(finding.reviewedAt)}`}
          {finding.reviewNote && `: ${finding.reviewNote}`}
        </div>
      )}

      {/* File reference */}
      {finding.file && (
        <div className="text-xs font-mono text-muted-foreground hover:text-foreground transition-colors cursor-default">
          {finding.file}
          {finding.line != null && `:${finding.line}`}
        </div>
      )}

      {/* Code snippet */}
      {finding.codeSnippet && (
        <div className="mt-2">
          {highlightLine(finding.codeSnippet, finding.line)}
        </div>
      )}

      {/* Remediation */}
      {finding.remediation && (
        <div className="flex items-start gap-2 text-sm text-muted-foreground bg-muted/50 rounded-md p-3">
          <Lightbulb className="h-4 w-4 text-yellow-500 mt-0.5 shrink-0" />
          <span>{finding.remediation}</span>
        </div>
      )}

      {/* Note editor */}
      {noteOpen && (
        <div id={noteEditorId} className="space-y-2 border-t pt-3">
          <textarea
            aria-label="Note on this finding"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            maxLength={MAX_REVIEW_NOTE_LENGTH}
            readOnly={saving}
            placeholder={(pendingStatus ?? currentStatus) === "dismissed" ? "Required: explain why this is not a real issue..." : "Add a note about this finding..."}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm min-h-[60px] resize-y focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={cancelNote} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={saveNote} disabled={saving}>
              {saving ? "Saving..." : "Save Note"}
            </Button>
          </div>
        </div>
      )}

      {/* Existing note display (when editor is closed) */}
      {!noteOpen && finding.reviewNote && finding.dismissedFrom !== "auto" && (
        <div className="text-xs text-muted-foreground bg-muted/30 rounded-md px-3 py-2 italic">
          Note: {finding.reviewNote}
        </div>
      )}
    </div>
  );
}
