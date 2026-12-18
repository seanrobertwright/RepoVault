import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { FINDING_STATUSES, MAX_REVIEW_NOTE_LENGTH } from "./types";
import type { Finding, FindingReviewResult, FindingStatus, ReportGrade, SeverityCounts } from "./types";

/** Why a review request can't be carried out, with the HTTP status that says so. */
export class ReviewError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

/** The answer to a review request that failed. */
export function reviewErrorResponse(error: unknown, route: string): NextResponse {
  if (error instanceof ReviewError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  logger.error("security_review_failed", { route, error: error instanceof Error ? error.message : String(error) });
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ReviewError(400, "The request body must be valid JSON");
  }
}

interface FindingReview {
  status: FindingStatus;
  /** Undefined leaves the note as it is, and an empty one removes it. */
  reviewNote: string | undefined;
}

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ReviewError(400, "The request body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

function parseNote(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new ReviewError(400, `${name} must be text`);
  const note = value.trim();
  if (note.length > MAX_REVIEW_NOTE_LENGTH) {
    throw new ReviewError(400, `${name} can have at most ${MAX_REVIEW_NOTE_LENGTH} characters`);
  }
  return note;
}

export function parseFindingIndex(text: string): number {
  if (!/^\d+$/.test(text)) throw new ReviewError(400, "The finding index must be a whole number");
  return Number(text);
}

export function parseFindingReview(body: unknown): FindingReview {
  const fields = parseBody(body);
  const status = FINDING_STATUSES.find((known) => known === fields.status);
  if (!status) throw new ReviewError(400, `status must be one of: ${FINDING_STATUSES.join(", ")}`);
  const reviewNote = parseNote(fields.reviewNote, "reviewNote");
  if (status === "dismissed" && !reviewNote) {
    throw new ReviewError(400, "Add a note that says why you are dismissing this finding");
  }
  return { status, reviewNote };
}

export function parseSignOff(body: unknown): { notes: string | undefined } {
  return { notes: parseNote(parseBody(body).notes, "notes") };
}

/** A completed report of this user, or the error that says why there is none. */
async function findCompletedReport(id: string, userId: string) {
  const report = await prisma.securityReport.findFirst({
    where: { id, userId },
    select: { status: true, findings: true },
  });
  if (!report) throw new ReviewError(404, "Report not found");
  if (report.status !== "completed") throw new ReviewError(409, "Only a completed report can be reviewed");
  return report;
}

/** The finding after a review by hand. It no longer counts as dismissed by an earlier report. */
function applyReview(finding: Finding, { status, reviewNote = finding.reviewNote }: FindingReview): Finding {
  return {
    ...finding,
    status,
    // JSON leaves out undefined fields.
    reviewNote: reviewNote || undefined,
    reviewedAt: new Date().toISOString(),
    dismissedFrom: status === "dismissed" ? "manual" : undefined,
    previousReportId: undefined,
  };
}

/**
 * The score and grade without dismissed findings, or null while no finding has been reviewed.
 * The rules are those of a scan in Rust, in crates/core/src/security/results.rs.
 */
function calculateReviewedScore(findings: Finding[]): { reviewedScore: number; reviewedGrade: ReportGrade } | null {
  const hasReviewed = findings.some((f) => f.status === "dismissed" || f.status === "acknowledged");
  if (!hasReviewed) return null;

  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) {
    if (f.status !== "dismissed") counts[f.severity]++;
  }
  const reviewedScore = Math.max(0, 100 - (counts.critical * 20 + counts.high * 8 + counts.medium * 3 + counts.low));
  const reviewedGrade: ReportGrade =
    reviewedScore < 50 || counts.critical > 0
      ? "critical"
      : reviewedScore < 80 || counts.high > 0 || counts.medium >= 5
        ? "warning"
        : "healthy";
  return { reviewedScore, reviewedGrade };
}

/** Every failed attempt means another change was saved, so only a constant stream of them gets here. */
const MAX_ATTEMPTS = 100;

/**
 * Saves a review of one finding, with the score that results from it. All findings of a report
 * share one column, so the update applies only if that column still holds what was read. If
 * another request changed it in between, this starts again from the new findings.
 */
export async function reviewFinding(
  report: { id: string; userId: string },
  index: number,
  review: FindingReview,
): Promise<FindingReviewResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { findings: stored } = await findCompletedReport(report.id, report.userId);
    const findings: Finding[] = JSON.parse(stored ?? "[]");
    if (index >= findings.length) throw new ReviewError(404, "Finding not found");

    const finding = applyReview(findings[index], review);
    findings[index] = finding;
    const { reviewedScore, reviewedGrade } = calculateReviewedScore(findings) ?? {
      reviewedScore: null,
      reviewedGrade: null,
    };
    const { count } = await prisma.securityReport.updateMany({
      where: { id: report.id, userId: report.userId, status: "completed", findings: stored },
      data: { findings: JSON.stringify(findings), reviewedScore, reviewedGrade },
    });
    if (count > 0) return { finding, reviewedScore, reviewedGrade };
  }
  throw new ReviewError(409, "This report is being changed too often. Try again");
}

/** Records when the user signed the report off. Signing off again replaces the time and the notes. */
export async function signOffReport(
  report: { id: string; userId: string },
  { notes }: { notes: string | undefined },
): Promise<{ reviewedAt: Date; reviewNotes: string | null }> {
  await findCompletedReport(report.id, report.userId);
  const signOff = { reviewedAt: new Date(), reviewNotes: notes || null };
  const { count } = await prisma.securityReport.updateMany({
    where: { id: report.id, userId: report.userId, status: "completed" },
    data: signOff,
  });
  if (count === 0) throw new ReviewError(404, "Report not found");
  return signOff;
}
