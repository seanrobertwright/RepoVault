---
phase: 22-ai-provider-realignment
plan: 05
subsystem: ai
tags: [provider-registry, ui, label, github-models, refactor]
requires:
  - "src/lib/ai/provider-registry.ts (getProviderDescriptor) — Plan 01"
provides:
  - "settings-client.tsx + ai-status-indicator.tsx read labels from the registry (no local label maps)"
affects:
  - "Phase 22 Success Criterion 4 (GitHub Copilot → GitHub Models) satisfied in settings + status surfaces"
tech-stack:
  added: []
  patterns:
    - "UI label consumers read getProviderDescriptor(id).label / .shortLabel — single registry source (D-05)"
key-files:
  created: []
  modified:
    - src/app/(dashboard)/settings/settings-client.tsx
    - src/components/layout/ai-status-indicator.tsx
decisions:
  - "Registry github-copilot descriptor already carries label/shortLabel 'GitHub Models' (Plan 01), so no literal string was hardcoded here — deleting the two local maps and swapping to descriptor reads was sufficient to relabel."
metrics:
  duration: ~3min
  completed: 2026-07-08
  tasks: 1
  files: 2
status: complete
---

# Phase 22 Plan 05: Provider Label/Status Registry Reads Summary

Replaced the two duplicated provider label maps (`PROVIDER_LABELS` in settings, `PROVIDER_SHORT` in the status indicator) with `getProviderDescriptor(id).label` / `.shortLabel` reads against the single registry (D-05). Because Plan 01's `github-copilot` descriptor already carries label/shortLabel `"GitHub Models"`, this display-only swap relabels "GitHub Copilot" → "GitHub Models" everywhere it renders (PROV-05, D-00c) with the persisted id `github-copilot` untouched.

## What Was Built

- **`settings-client.tsx`**: deleted the local `PROVIDER_LABELS` object; imported `getProviderDescriptor` from `@/lib/ai/provider-registry`; replaced both render-site lookups (`Connected to …` and `… configured`) with `getProviderDescriptor(aiStatus.provider)?.label ?? aiStatus.provider`.
- **`ai-status-indicator.tsx`**: deleted the local `PROVIDER_SHORT` object; imported `getProviderDescriptor`; replaced `providerLabel` derivation with `getProviderDescriptor(status.provider)?.shortLabel ?? ""`.
- No styling touched — data-source swap only; no raw-palette Tailwind utilities introduced (UI-SPEC design-token rule respected).

## Verification

- `npm run type-check` exits 0.
- `grep -c 'GitHub Copilot' settings-client.tsx` = 0 (old label gone).
- `grep -c 'PROVIDER_LABELS' settings-client.tsx` = 0 (local map removed).
- `grep -c 'PROVIDER_SHORT' ai-status-indicator.tsx` = 0 (local map removed).
- `grep -c '"Copilot"' ai-status-indicator.tsx` = 0 (old short label gone).
- `grep -c 'getProviderDescriptor' settings-client.tsx` = 3, `ai-status-indicator.tsx` = 2 (both read the registry).

## Deviations from Plan

None — plan executed exactly as written.

## Threat Mitigations Applied

| Threat ID | Disposition | How mitigated here |
|-----------|-------------|--------------------|
| T-22-13 | mitigate | Both displays now read the single registry descriptor; grep gates assert no local label/short map survives (D-05), so the status pill and settings label cannot disagree. |
| T-22-14 | accept | Labels are non-secret display strings; persisted id `github-copilot` unchanged, carries no credential. |
| T-22-SC | accept | No packages installed. |

## Known Stubs

None.

## Self-Check: PASSED

- FOUND: src/app/(dashboard)/settings/settings-client.tsx (modified)
- FOUND: src/components/layout/ai-status-indicator.tsx (modified)
- FOUND commit: 0fc30b2 (Task 1)
