# Skill Security & User Review — Design Spec

> Approved 2026-04-12

## Overview

Two independent features that integrate into the existing security scanning framework:

1. **Skill Security Scanner** — A new `skill-audit` test that detects and analyzes AI coding assistant skills embedded in repos
2. **User Review System** — Finding-level annotations, dismissals, and report sign-off across all security scan types

---

## Workstream 1: Skill Security Scanner

### Scan Target: Provider Skill Paths

When scanning a repo, walk the tree for these directories/files:

| Provider | Project-Local Paths |
|---|---|
| Claude Code | `.claude/skills/<name>/SKILL.md` |
| OpenAI Codex | `.agents/skills/<name>/SKILL.md`, `.codex/skills/<name>/SKILL.md` |
| Cursor | `.cursor/skills/`, `.cursor/rules/`, `.agents/skills/` |
| OpenCode | `.opencode/skills/`, `.agents/skills/` |
| Gemini CLI | `GEMINI.md` |
| Cross-compat | `AGENTS.md` (root + subdirectories) |

For "Scan My Local Skills", scan these global paths on the user's machine:

| Provider | Global Paths |
|---|---|
| Claude Code | `~/.claude/skills/` |
| Codex | `~/.agents/skills/`, `/etc/codex/skills/` |
| Cursor | `~/.cursor/skills/`, `~/.claude/skills/`, `~/.codex/skills/` |
| OpenCode | `~/.config/opencode/skills/`, `~/.claude/skills/`, `~/.agents/skills/` |
| Gemini CLI | `~/.gemini/` |

### Detection Rules

All findings use `testId: "skill-audit"`.

#### Permission Scope (SKILL.md frontmatter)

- `Bash` in `allowed-tools` → **high** — "Skill requests Bash access, which allows arbitrary command execution"
- `Write` + `Edit` both present → **medium** — "Skill requests both Write and Edit file access"
- No `allowed-tools` declared → **medium** — "Skill does not declare required permissions"

#### Network Exfiltration (script files: .sh, .py, .js, .ts)

- `curl`, `wget`, `fetch`, `http.request`, `axios`, `requests.get/post`, `urllib`, `ssh`, `scp`, `nc`/`netcat` to unknown URLs → **critical**
- Same patterns to known registries (npmjs.org, pypi.org, github.com) → **info**

#### Code Execution

- `eval()`, `exec()`, `Function()` constructor → **high**
- `child_process`, `subprocess`, `os.system`, `os.popen` → **high**
- `curl | bash`, `wget | sh`, pipe-to-shell → **critical**

#### File System Escape

- Absolute paths (`/etc/`, `/usr/`, `C:\`) → **critical**
- Home directory access (`$HOME`, `~`, `%USERPROFILE%`) → **critical**
- Parent traversal (`../`) outside skill dir → **high**
- Writes to dotfiles (`.bashrc`, `.ssh/`, `.gitconfig`, `.npmrc`) → **critical**

#### Obfuscation

- Base64 encode/decode (`btoa`, `atob`, `base64`, `Buffer.from(..., 'base64')`) → **high**
- `String.fromCharCode`, hex string construction → **high**
- Minified/packed code (entropy-based detection) → **medium**

#### Integrity

- Script files in directory not referenced by SKILL.md → **medium** — "Undeclared script: scripts/hidden.sh"
- SKILL.md references scripts that don't exist → **low** — "Missing referenced script"

#### Secrets (reuse existing scanner patterns)

- API keys, tokens, passwords in skill files → **critical**

### Integration Points

- **Test registration**: Add `"skill-audit"` to `ScanTestId` union in `types.ts`
- **SCAN_TESTS entry**: `{ id: "skill-audit", name: "Skill Security Audit", description: "AI assistant skills: permissions, exfiltration, execution risks", group: "local", icon: "🧩" }`
- **Full preset**: Append `"skill-audit"` to `full.tests` array
- **Scanner file**: `crates/core/src/security/skills.rs` since #65, which ported `src/lib/security/scanners/skill-audit.ts` and deleted it. It never follows a link out of the folder it audits.
- **Scanner registry**: Since #64, scans run in Rust. Every check is listed in `Check` in `crates/core/src/security/checks.rs`, and since #65 every one runs there

### Repo Card Skill Count

When repo data is fetched/synced, detect skill directories and store a count. Display on repo cards as a small badge (e.g., "3 skills") so users know before scanning.

### "Scan My Local Skills" Button

- New button on the Security page (alongside "New Report")
- Creates a special report with `repoName: "Local Skills"` and `isExternal: false`
- Scans global skill paths listed above
- Uses the same scoring and carried-over dismissals as a repo scan, with a different scan target

---

## Workstream 2: User Review System

### Data Model Changes

#### Finding JSON (inline fields added)

```typescript
interface Finding {
  // Existing fields
  testId: string;
  testName: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  message: string;
  file?: string;
  line?: number;
  codeSnippet?: string;
  remediation?: string;
  // New review fields
  status?: "open" | "acknowledged" | "dismissed"; // default: "open"
  reviewNote?: string;
  reviewedAt?: string; // ISO datetime
  dismissedFrom?: string; // "auto" | "manual"
  previousReportId?: string; // if auto-dismissed, which report it came from
}
```

#### SecurityReport (new columns)

```prisma
model SecurityReport {
  // ...existing fields...
  reviewedScore  Int?      // recalculated excluding dismissed findings
  reviewedGrade  String?   // grade from reviewed score
  reviewedAt     DateTime? // when user signed off
  reviewNotes    String?   // report-level notes
}
```

### API Endpoints

#### PATCH `/api/security/reports/[id]/findings/[index]`

Update a single finding's review status.

```json
// Request
{
  "status": "dismissed",
  "reviewNote": "This curl hits our internal npm registry - safe"
}

// Response
{
  "finding": { ...updated finding... },
  "reviewedScore": 88,
  "reviewedGrade": "healthy"
}
```

- `status: "dismissed"` requires `reviewNote` to be non-empty
- Recalculates `reviewedScore` and `reviewedGrade` on every update
- Sets `reviewedAt` on the finding to current timestamp
- Sets `dismissedFrom: "manual"` on a dismissed finding. Any other status removes it, and every review by hand removes `previousReportId`
- Leaving out `reviewNote` keeps the note, and an empty one removes it. A dismissal always needs one in the request
- `reviewedScore` and `reviewedGrade` are `null` when every finding is open again
- Simultaneous changes to different findings are all kept

#### POST `/api/security/reports/[id]/sign-off`

Sign off on the entire report.

```json
// Request
{ "notes": "Reviewed all findings, comfortable with this repo" }

// Response
{ "reviewedAt": "2026-04-12T...", "reviewNotes": "..." }
```

- Records the timestamp. Only the report's owner can sign it off, so there is no separate user
- Stores report-level notes. They are optional, and `reviewNotes` is `null` without them

#### Errors of both endpoints

| Status | When |
|---|---|
| 400 | The body isn't a JSON object, the status is unknown, a note isn't text or has more than `MAX_REVIEW_NOTE_LENGTH` characters, a dismissal has no note, or the index isn't a whole number |
| 401 | Nobody is signed in |
| 404 | The report is missing or belongs to another user, or the index is past the last finding |
| 409 | The report isn't completed. The finding endpoint also answers this when other changes to the report kept getting in first, and then the request can be sent again |

Nothing changes when a request fails.

### Dismissal Persistence Across Re-Scans

When a new scan is created for a repo that has previous reports:

1. Query the most recent completed report for the same `repoName`
2. Parse its findings for any with `status: "dismissed"`
3. For each dismissed finding, check if the new scan has a matching finding (`testId` + `file` + `message` — strict match)
   - A finding that the user reviewed and left open or acknowledged isn't dismissed because of another one like it. They are told apart by `line`, and it gets `status: "open"` in the new report, so later scans keep it open too. If their lines changed, none is dismissed
4. If matched, auto-apply the dismissal:
   - `status: "dismissed"`
   - `reviewNote`: original note
   - `dismissedFrom: "auto"`
   - `previousReportId`: ID of the report it was carried from
   - `reviewedAt`: original review timestamp
5. Recalculate `reviewedScore` and `reviewedGrade` with auto-dismissals applied

The user sees these as: "Auto-dismissed — previously reviewed on Apr 12, 2026: *Hits our internal npm registry*"

User can re-open any auto-dismissed finding by changing its status back to `open`.

### Score Calculation

```text
reviewedScore = 100 - (non-dismissed criticals × 20 + non-dismissed highs × 8 + non-dismissed mediums × 3 + non-dismissed lows × 1)
```

Uses the same rules as the scan's own score, just filtered to exclude `status: "dismissed"` findings. A scan computes it in `crates/core/src/security/results.rs`. The review handlers, still in Next.js, compute it in `src/lib/security/review.ts`.

### UI Changes

#### Report Detail — Finding Rows

- Status dropdown: Open | Acknowledge | Dismiss
- Note text field (expands on click, required for dismiss)
- Dismissed findings: muted opacity, strikethrough severity badge, still visible

#### Report Detail — Score Header

```text
Scanner Score: 62 / Warning
  Your Review: 88 / Healthy  (3 findings dismissed)
  [ Sign Off on Report ]
```

- Raw score always shown, never modified
- Reviewed score shown only after at least one finding is reviewed
- Sign-off button records timestamp, shows badge: "Reviewed by Sean on Apr 12, 2026"

#### Report Card (list view)

- Show reviewed score/grade if available, with small label "(reviewed)"
- Raw score accessible on hover or in detail view

### Export Updates

All export formats (markdown, PDF, DOCX) include:

- Both scores in the header section
- Sign-off info if present: "Report reviewed by [user] on [date]"
- Report-level notes if present
- Each dismissed finding rendered with:
  - `[DISMISSED]` label
  - Strikethrough or muted styling (format-appropriate)
  - User's review note inline
  - "Auto-dismissed from previous scan" if applicable

---

## File Manifest

### New Files

- `src/lib/security/scanners/skill-audit.ts` — skill scanner implementation
- `src/app/api/security/reports/[id]/findings/[index]/route.ts` — finding review endpoint
- `src/app/api/security/reports/[id]/sign-off/route.ts` — report sign-off endpoint
- `prisma/migrations/YYYYMMDD_add_review_fields/migration.sql` — schema migration

### Modified Files

- `prisma/schema.prisma` — add 4 columns to SecurityReport
- `src/lib/security/types.ts` — add `skill-audit` to ScanTestId, SCAN_TESTS, full preset; extend Finding interface
- `src/lib/security/scanners/index.ts` — register skill-audit scanner
- `src/lib/security/orchestrator.ts` — dismissal persistence logic on scan creation
- `src/lib/security/scoring.ts` — reviewed score calculation helper
- `src/lib/security/export/markdown.ts` — include review data
- `src/lib/security/export/pdf.ts` — include review data
- `src/lib/security/export/docx.ts` — include review data
- `src/components/security/report-detail.tsx` — finding review UI, dual score, sign-off
- `src/components/security/new-report-dialog.tsx` — "Scan My Local Skills" option
- `src/components/security/security-reports-client.tsx` — local skills button
- `src/components/dashboard/repo-card.tsx` — skill count badge
