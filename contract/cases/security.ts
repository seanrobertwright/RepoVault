import type { ContractCase, Kind } from "../harness/case";

const review = (kind: Kind, name: string, path: string, body: Pick<ContractCase, "json" | "text">): ContractCase => ({
  handler: "PATCH /api/security/reports/[id]/findings/[index]",
  kind,
  name,
  path: `/api/security/reports/${path}`,
  ...body,
});

const signOff = (kind: Kind, name: string, id: string, body: Pick<ContractCase, "json" | "text">): ContractCase => ({
  handler: "POST /api/security/reports/[id]/sign-off",
  kind,
  name,
  path: `/api/security/reports/${id}/sign-off`,
  ...body,
});

const DISMISS = { json: { status: "dismissed", reviewNote: "Our own registry" } };

/** Every handler for reviewing a security report. */
export const securityCases: ContractCase[] = [
  review("success", "dismisses a finding with a note", "report-done/findings/0", {
    json: { status: "dismissed", reviewNote: "  Our own registry  " },
  }),
  review("success", "acknowledges a finding without a note", "report-done/findings/1", {
    json: { status: "acknowledged" },
  }),
  review("success", "reopens a finding that was dismissed automatically", "report-done/findings/2", {
    json: { status: "open" },
  }),
  review("success", "removes a note", "report-done/findings/2", {
    json: { status: "acknowledged", reviewNote: " " },
  }),
  review("success", "ignores fields it does not know", "report-done/findings/1", {
    json: { status: "acknowledged", severity: "info", userId: "user-bob", dismissedFrom: "auto" },
  }),
  review("signed-out", "signed out", "report-done/findings/0", DISMISS),
  review("other-user", "another user's report", "report-bob/findings/0", DISMISS),
  review("bad-input", "unknown report", "missing/findings/0", DISMISS),
  review("bad-input", "report that is still running", "report-running/findings/0", DISMISS),
  review("bad-input", "index past the last finding", "report-done/findings/3", DISMISS),
  review("bad-input", "negative index", "report-done/findings/-1", DISMISS),
  review("bad-input", "index that is not whole", "report-done/findings/0.5", DISMISS),
  review("bad-input", "index that is not a number", "report-done/findings/first", DISMISS),
  review("bad-input", "index in another notation", "report-done/findings/1e0", DISMISS),
  review("bad-input", "unknown status", "report-done/findings/0", { json: { status: "fixed" } }),
  review("bad-input", "status that every object has", "report-done/findings/0", { json: { status: "toString" } }),
  review("bad-input", "no status", "report-done/findings/0", { json: { reviewNote: "Seen" } }),
  review("bad-input", "dismissing without a note", "report-done/findings/0", { json: { status: "dismissed" } }),
  review("bad-input", "dismissing with a blank note", "report-done/findings/0", {
    json: { status: "dismissed", reviewNote: "  " },
  }),
  review("bad-input", "note that is not text", "report-done/findings/0", {
    json: { status: "acknowledged", reviewNote: 7 },
  }),
  review("bad-input", "note that is too long", "report-done/findings/0", {
    json: { status: "acknowledged", reviewNote: "x".repeat(2001) },
  }),
  review("bad-input", "body that is not an object", "report-done/findings/0", { text: "null" }),
  review("bad-input", "malformed JSON", "report-done/findings/0", { text: "{" }),

  signOff("success", "with notes", "report-done", { json: { notes: "  Comfortable with this repo  " } }),
  signOff("success", "without notes", "report-done", { json: {} }),
  signOff("success", "with blank notes", "report-done", { json: { notes: " " } }),
  signOff("signed-out", "signed out", "report-done", { json: {} }),
  signOff("other-user", "another user's report", "report-bob", { json: {} }),
  signOff("bad-input", "unknown report", "missing", { json: {} }),
  signOff("bad-input", "report that is still running", "report-running", { json: {} }),
  signOff("bad-input", "notes that are not text", "report-done", { json: { notes: ["Seen"] } }),
  signOff("bad-input", "notes that are too long", "report-done", { json: { notes: "x".repeat(2001) } }),
  signOff("bad-input", "malformed JSON", "report-done", { text: "{" }),
];
