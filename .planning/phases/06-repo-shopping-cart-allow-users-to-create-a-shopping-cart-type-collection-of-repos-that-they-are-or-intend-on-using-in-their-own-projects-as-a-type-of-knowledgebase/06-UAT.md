---
status: complete
phase: 06-repo-shopping-cart
source: 06-01-SUMMARY.md, 06-02-SUMMARY.md, 06-03-SUMMARY.md, 06-04-SUMMARY.md, 06-05-SUMMARY.md, 06-06-SUMMARY.md
started: 2026-03-22T12:20:00Z
updated: 2026-03-22T12:40:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Create a Project
expected: On the Projects page, clicking "New Project" opens a modal where you enter a name and description. Submitting creates the project and it appears as a card in the grid.
result: pass

### 2. Pin, Archive, and Delete Projects
expected: Each project card has quick actions. Pinning moves the project to the top. Archiving makes it read-only with visual distinction. Deleting removes it (with confirmation).
result: issue
reported: "deleting a project messes up the Projects page - main content shows No projects yet but sidebar still shows Projects (1) with project listed"
severity: major

### 3. Sidebar Projects Section
expected: The sidebar shows an expandable "Projects" section listing project names with repo counts. Clicking a project navigates to its detail page.
result: pass

### 4. Project Detail with Inline Editing
expected: The project detail page shows the name and description as inline-editable fields. Clicking them allows editing in place.
result: pass

### 5. Add Repos to Project
expected: An "Add to Project" button/dropdown is available on dashboard cards, trending cards, and scout suggestion cards. It shows a two-step flow: pick project, then pick status.
result: pass

### 6. Per-Repo Status and Notes
expected: Each repo in a project has a clickable status badge (using/evaluating/planned/deprecated) and an inline notes editor with markdown preview.
result: pass

### 7. Auto-Derived Tech Stack Bar
expected: The project detail page shows a tech stack bar derived from repo languages and topics, with language pills sorted by frequency.
result: pass

### 8. Resizable Split View
expected: Clicking a repo in a project opens an inline GitHub viewer in a resizable split view panel alongside the repo list.
result: issue
reported: "the readme does not render in markdown"
severity: minor

### 9. Drag-and-Drop Reorder
expected: Repos within a project can be reordered by dragging. Projects in the sidebar can also be reordered by dragging.
result: pass

### 10. Export as Markdown or JSON
expected: A project can be exported via an export dialog that offers Markdown and JSON format options. Clicking one downloads a file.
result: pass

### 11. Archive Read-Only Mode
expected: An archived project shows a visual distinction and all editing controls (add, remove, reorder, edit notes/status) are disabled.
result: pass

### 12. README Preview on Repo Cards
expected: Each repo card in a project has an expandable README preview that lazy-loads on first expand and truncates with a "show more" toggle.
result: pass

## Summary

total: 12
passed: 10
issues: 2
pending: 0
skipped: 0

## Gaps

- truth: "Deleting a project refreshes the project list and sidebar"
  status: failed
  reason: "User reported: deleting a project messes up the Projects page - main content shows No projects yet but sidebar still shows Projects (1) with project listed"
  severity: major
  test: 2
  root_cause: ""
  artifacts: []
  missing: []
  debug_session: ""

- truth: "README renders as formatted markdown in the split view inline GitHub viewer"
  status: failed
  reason: "User reported: the readme does not render in markdown"
  severity: minor
  test: 8
  root_cause: ""
  artifacts: []
  missing: []
  debug_session: ""
