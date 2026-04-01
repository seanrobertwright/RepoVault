# Security Reports — Design Spec

## Overview

Refactor the `/security` sidebar page from a GitHub-only dashboard into a unified security reports system. Combines vendor-scan local source scanning with GitHub API security data into persistent, scoreable, exportable reports.

The per-repo Security tab in RepoView remains untouched.

## Architecture

**Approach:** Full integration into existing security route. Database-backed reports (Prisma models), API routes for CRUD and scan orchestration, React Query hooks for data fetching, background job execution with polling and toast notifications.

### File System Paths

| URL Route | File Path |
|-----------|-----------|
| `/security` | `src/app/(dashboard)/security/` |
| `/security/reports/[id]` | `src/app/(dashboard)/security/reports/[id]/` |
| API routes | `src/app/api/security/reports/` (separate from existing `api/github/security/`) |

### Routes

| Route | Purpose |
|-------|---------|
| `/security` | Report list page (replaces current dashboard) |
| `/security/reports/[id]` | Report detail view with drill-down |

### API Routes

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/security/reports` | GET | List reports (with search, filter, sort) |
| `/api/security/reports` | POST | Create new report (starts background job) |
| `/api/security/reports/[id]` | GET | Get report detail with all findings |
| `/api/security/reports/[id]` | DELETE | Delete a report |
| `/api/security/reports/[id]/status` | GET | Poll job status (for in-progress reports) |
| `/api/security/reports/[id]/export` | GET | Export report (query param: format=pdf|docx|md) |

## Data Model

### SecurityReport (new Prisma model)

| Field | Type | Description |
|-------|------|-------------|
| id | String @id | cuid |
| userId | String | Owner |
| repoName | String | Full repo name (owner/repo) |
| repoUrl | String | GitHub URL or external URL |
| isExternal | Boolean | Whether repo is external (not in vault) |
| commitSha | String? | Commit SHA at scan time |
| preset | String | "quick", "full", or "custom" |
| selectedTests | Json | Array of test IDs that were selected |
| status | String | "pending", "running", "completed", "failed" |
| completedTests | Int | Count of tests finished (0 to totalTests) |
| totalTests | Int | Count of tests selected |
| score | Int? | 0-100, null until complete |
| grade | String? | "critical", "warning", "healthy" |
| recommendation | String? | "approve", "review", "reject" |
| recommendationReason | String? | One-line rationale |
| topConcern | String? | Brief label of worst finding |
| severityCounts | Json? | { critical, high, medium, low, info } |
| testsPassed | Int? | Count of tests that passed |
| testsFailed | Int? | Count of tests that failed |
| duration | Int? | Scan duration in milliseconds |
| findings | Json? | Full findings array (structured) |
| createdAt | DateTime @default(now()) | Report creation time |
| updatedAt | DateTime @updatedAt | Last update |

The `User` model requires a new relation: `securityReports SecurityReport[]`.

**Findings size cap:** Findings are capped at 500 per report. If a scan produces more, only the 500 highest-severity findings are stored, with an info-level finding noting the truncation.

### Finding structure (within findings Json)

```typescript
interface Finding {
  testId: string;          // e.g. "secrets", "dependabot"
  testName: string;        // e.g. "Secrets Detection"
  severity: "critical" | "high" | "medium" | "low" | "info";
  message: string;         // Description of finding
  file?: string;           // File path
  line?: number;           // Line number
  codeSnippet?: string;    // Surrounding code context
  remediation?: string;    // Suggested fix
}
```

### UserSettings additions

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| securityStalenessDays | Int | 30 | Days before report shows "Redo" button |
| securityDefaultPreset | String | "full" | Default preset in New Report dialog |

## Scan Tests (9 total)

### Local Source Scans (vendor-scan)

| ID | Name | Description |
|----|------|-------------|
| secrets | Secrets Detection | API keys, private keys, env files, cloud credentials (AWS/GCP/Azure) |
| executables | Executables & Hooks | Setuid binaries, postinstall hooks, execute-bit files |
| supply-chain | Supply Chain Risks | Curl-pipe-bash, unpinned git clones, obfuscation, eval/exec |
| license | License Compliance | License file presence, type detection, SECURITY.md |
| dependency-health | Dependency Health | Lockfile hygiene, version pinning, audit tooling, staleness |
| custom-rules | Custom Rules | XSS patterns, SQL injection, hardcoded HTTP URLs |

### GitHub API Scans

| ID | Name | Description |
|----|------|-------------|
| dependabot | Dependabot Vulnerabilities | Known CVEs in dependencies |
| code-scanning | Code Scanning Alerts | CodeQL and third-party tool findings |
| sbom | SBOM / Dependency Inventory | Full software bill of materials |

## Scan Presets

| Preset | Tests Included |
|--------|---------------|
| Quick Scan | secrets, license, dependabot (3 tests) |
| Full Scan | All 9 tests |
| Custom | User picks individually |

## Scoring System

**Score:** 0-100, calculated from weighted findings. Higher = safer.

**Weights:**
- Critical finding: -20 points each
- High finding: -8 points each
- Medium finding: -3 points each
- Low finding: -1 point each
- Info finding: 0 points

**Base score:** 100, subtract weighted findings, floor at 0.

**Traffic light thresholds (score AND severity aligned):**
- Red (Critical): score < 50 OR any critical findings
- Amber (Warning): score < 80 OR any high findings OR 5+ medium findings
- Green (Healthy): score >= 80 AND no critical/high findings AND fewer than 5 medium

**Recommendation logic (derived from grade):**
- Red (Critical): REJECT
- Amber (Warning): REVIEW REQUIRED
- Green (Healthy): APPROVE

This ensures the traffic light and recommendation are always consistent -- no green light with a REJECT.

## UI Components

### 1. Report List Page (`/security`)

- **Header:** "Security Reports" title + "+ New Report" button
- **Search + filters row:**
  - Text search (repo name)
  - Status filter dropdown (All / Critical / Warning / Healthy / In Progress / Failed)
  - Age filter dropdown (All / Stale / Fresh)
  - Sort dropdown (Worst First default / Best First / Newest / Oldest)
- **"Redo" button** creates a new report (preserving the old one for history). The stale report card shows both the redo button and remains clickable to view the old report.
- **Stacked report cards**, each showing:
  - Traffic light (glowing circle, color-coded)
  - Repo name + severity badge label
  - Age ("12 days ago") + stale indicator if past threshold
  - "Redo" button (refresh icon) when stale
  - Severity counts (colored dots: Critical, High, Medium)
  - Tests passed/failed (X/9 format)
  - Top concern (lightning bolt prefix)
  - Score (/100, large, color-matched)
  - In-progress cards: spinner, progress bar, test completion count
- Cards are clickable, navigate to detail view

### 2. New Report Dialog (Modal)

**Step 1: Select Repository**
- Type-ahead autocomplete searching vault repos (shows sync status)
- "Or paste external URL" section with quarantine note
- "Next: Select Tests" button

**Step 2: Select Tests**
- Preset bundle buttons: Quick Scan (3), Full Scan (9), Custom
- Grouped checklist: "Local Source Scans" and "GitHub API Scans" sections
- Each test has checkbox, name, and description subtitle
- Info note: GitHub API scans require repo access
- "Back" and "Run Security Report" buttons

### 3. Report Detail View (`/security/reports/[id]`)

**Header area:**
- Back link, Re-run button, Export dropdown (PDF / DOCX / Markdown)
- Traffic light + repo name + scan metadata (preset, date, duration, commit SHA)
- Large score display

**Executive summary card:**
- Five severity count tiles (Critical through Info)
- Tests passed/failed progress bar
- Recommendation badge with rationale (Approve / Review Required / Reject)

**Severity filter bar:**
- Toggle buttons for each severity level with counts

**Expandable test categories:**
- Collapsible accordion per test
- Header: icon, test name, severity badges, PASS/FAIL indicator
- Expanded: list of individual findings, each with:
  - Severity tag + description
  - File:line reference
  - Syntax-highlighted code snippet (offending line highlighted)
  - Remediation suggestion

### 4. Settings Card (in `/settings`)

New card in existing settings page:
- Shield icon, "Security Reports" title
- Report Staleness Threshold: dropdown (7 / 14 / 30 / 60 / 90 days), default 30
- Default Scan Preset: dropdown (Quick Scan / Full Scan / Custom), default Full Scan

## Background Job Flow

**Execution model:** The POST endpoint creates the report record, then uses a fire-and-forget async function (not awaited) to run the scan. The scan function updates the database as it progresses. This works because:
- Next.js serverless functions on Vercel have `waitUntil()` for background work
- In self-hosted/dev mode, the unawaited promise runs to completion in the Node process
- If the server restarts mid-scan, a startup check marks any "running" reports older than 30 minutes as "failed" with a note

**Concurrency limit:** Max 2 running reports per user. POST returns 429 if limit reached.

**Scan timeout:** Individual tests timeout after 5 minutes. Full scan timeout of 30 minutes. On timeout, the report is marked "failed" with partial results preserved.

**Flow:**
1. User submits New Report form
2. POST `/api/security/reports` creates a `SecurityReport` record with status "pending"
3. Server starts scan execution asynchronously (fire-and-forget)
4. Local scans and GitHub API scans run in two parallel groups; tests within each group run sequentially
5. Each test completion updates the report record (completedTests, partial findings)
6. Client polls `/api/security/reports/[id]/status` every 3 seconds while status is "running"
7. On completion: status set to "completed", score calculated, grade/recommendation derived
8. Toast notification shown to user: "Security report for {repo} is complete"
9. In-progress card in list view updates to show final result

## Export Format

**Libraries:**
- **Markdown:** Direct string generation (no library needed)
- **PDF:** `@react-pdf/renderer` -- generates PDF server-side from React components
- **DOCX:** `docx` (npm package) -- programmatic DOCX generation

All three formats include:

1. **Executive Summary** -- repo name, date, score, grade, recommendation, severity breakdown, tests passed/failed
2. **Detailed Findings** -- grouped by test category, each finding with severity, description, file:line, code snippet, remediation

## Scan Execution

### Vendor-scan integration

Vendor-scan (https://github.com/djsdev123/vendor-scan) is an external shell-based security scanner. It is NOT currently in the codebase. Implementation approach:

- **Rewrite scan logic in TypeScript** rather than depending on the shell scripts. The vendor-scan patterns are well-documented regex/grep patterns that translate directly to Node.js code. This avoids shell dependencies, works cross-platform, and integrates cleanly with the Next.js codebase.
- Scan logic lives in `src/lib/security/scanners/` with one module per test (e.g., `secrets.ts`, `supply-chain.ts`).
- Each scanner exports a function: `(repoDir: string) => Promise<Finding[]>`
- Pattern definitions are ported from vendor-scan's `scans/1-security.md` and `scans/2-dependency-health.md`.

### Local source scans

- For vault repos: shallow clone (`git clone --depth 1`) to a temp directory under `os.tmpdir()`
- For external repos: same shallow clone from provided URL
- **Quarantine safety:** clones use `--config core.hooksPath=/dev/null` to disable git hooks. Temp directory is isolated per scan. Max clone size: 500MB (checked via recursive `fs.stat` after clone, aborted if exceeded). 30-minute timeout per scan.
- Run TypeScript scanner modules against cloned directory
- Output: structured `Finding[]` per test
- Clean up temp directory after scan (in a `finally` block)

### GitHub API scans

- Use existing GitHub API integration (Octokit)
- Fetch Dependabot alerts, code scanning alerts, SBOM data
- Transform into the same Finding structure
- External repos without GitHub access: these tests are skipped with an info-level note

## Key Technical Notes

- Follows existing app patterns: server component page -> client component -> API routes -> Prisma
- React Query hooks for data fetching with `useQuery` (list, detail, status polling) and `useMutation` (create, delete)
- Toast notifications via existing toast system
- Export generation happens server-side (API route returns file download)
- Quarantine directories cleaned up after scan completion
- GitHub API scans gracefully handle permission/feature unavailability (existing pattern from current security dashboard)
