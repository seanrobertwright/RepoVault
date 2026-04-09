# Fork Freshness Checking

**Date:** 2026-04-09
**Status:** Approved

## Problem

RepoVault tracks forked repos but has no way to tell users whether their forks are up to date with their upstream parent. Users with many forks have no visibility into which ones have fallen behind.

## Solution

Add background fork freshness checking during GitHub sync. Store commit distance from upstream and surface it on repo cards, the dashboard, and settings.

## Schema Changes

### Repo model (add fields)

| Field | Type | Default | Purpose |
|-------|------|---------|---------|
| `parentFullName` | `String?` | null | Upstream repo, e.g. "original-owner/repo" |
| `behindBy` | `Int?` | null | Commits behind upstream default branch |
| `aheadBy` | `Int?` | null | Commits ahead of upstream |
| `forkCheckedAt` | `DateTime?` | null | Last freshness check timestamp |

### UserSettings model (add field)

| Field | Type | Default | Purpose |
|-------|------|---------|---------|
| `forkStalenessThreshold` | `Int` | 10 | Commits behind before skull icon appears |

## Sync Logic

During the existing GitHub sync cycle (`import-repos.ts`), for each repo where `isFork === true`:

1. **Get parent info**: Call `GET /repos/{owner}/{repo}` -- response includes `parent.full_name` and `parent.default_branch`
2. **Compare branches**: Call `GET /repos/{parent_full_name}/compare/{parent_default_branch}...{fork_owner}:{fork_default_branch}` -- response includes `behind_by` and `ahead_by`
3. **Persist**: Update the repo record with `parentFullName`, `behindBy`, `aheadBy`, `forkCheckedAt`

**Error handling**: If the parent repo has been deleted or the API call fails, set `behindBy = null` and `forkCheckedAt = now()` so we don't retry every sync. Surface "Unable to check" in the UI.

**Rate limiting**: Fork checks are bounded by the number of user forks (typically < 50). If a user has many forks, batch and respect GitHub rate limits. Skip repos already checked within the sync interval.

## UI Changes

### Repo Card (`repo-card.tsx`)

For repos where `isFork === true` and freshness data exists, add an indicator below the existing metadata row:

- **Up to date** (`behindBy === 0`): Green subtle text "Up to date"
- **Behind, under threshold** (`behindBy > 0 && behindBy < threshold`): Muted text, e.g. "7 behind"
- **Behind, at or over threshold** (`behindBy >= threshold`): Skull-and-crossbones icon + "23 behind" in warning/destructive color
- **Not checked** (`forkCheckedAt === null`): No indicator shown
- **Check failed** (`forkCheckedAt !== null && behindBy === null`): Muted "Unable to check"

### Dashboard Widget

Add a fork health summary card to the dashboard stats area:

- Shows: "4 of 12 forks are behind upstream"
- Highlights count of forks at or over the skull threshold
- Links to All Repos page filtered to show forks

### Settings Page

Add a "Fork Freshness" card (using existing settings card pattern):

- **Staleness Threshold** dropdown: 5 / 10 / 20 / 50 commits
- Description: "Forks this many commits behind upstream will be flagged with a warning icon"
- Persisted via `PUT /api/settings/sync` (same pattern as other settings)

### All Repos / Dashboard Cards

No new sort or filter options. Fork freshness is surfaced only through the visual indicators on cards and the dashboard summary widget.

## API Changes

### `PUT /api/settings/sync`

Accept and persist `forkStalenessThreshold` field (same pattern as `securityStalenessDays`).

### `GET /api/settings/sync`

Return `forkStalenessThreshold` in the response.

### Repo API responses

Include the new fields (`parentFullName`, `behindBy`, `aheadBy`, `forkCheckedAt`) in all repo responses. No new endpoints needed.

## Data Flow

```
GitHub Sync triggers
  -> For each fork repo:
     -> GET /repos/{owner}/{repo} (get parent info)
     -> GET /repos/{parent}/compare/{base}...{head} (get commit distance)
     -> UPDATE repo SET parentFullName, behindBy, aheadBy, forkCheckedAt
  -> Dashboard reads from DB (instant, no API calls at render time)
  -> Repo cards read behindBy + user's forkStalenessThreshold
  -> Display appropriate indicator
```

## Icon

The warning indicator uses a skull-and-crossbones icon (`Skull` from lucide-react) for forks that meet or exceed the configured staleness threshold.
