# Unified Search Design

## Overview

Merge vault search and GitHub search into a single search experience on the `/search` page. A new "Your Vault" tab appears first, showing instant local results from the user's saved repos. GitHub tabs (Repositories, Issues, Pull Requests, Users) remain unchanged.

## What Changes

- `/search` page gets a "Your Vault" tab as the first/default tab
- Vault results are instant (local DB query, no GitHub API call)
- Tab order: Your Vault | Repositories | Issues | Pull Requests | Users
- Page title changes from "Search GitHub" to "Search"

## What Stays the Same

- Dashboard search bar — unchanged, still filters repo grid in-place
- Command palette — unchanged, navigates to `/search?q=X`
- GitHub search tabs — unchanged behavior and API
- `/api/search` route — unchanged
- `/api/repos` route — already supports `?search=` parameter

## New Pieces

### `useSearchVault` hook

Added to `src/hooks/use-search.ts`. Queries `/api/repos?search=...` which already supports search by name, fullName, description, and owner via Prisma.

### Vault results rendering

A vault results section in the search client that renders matching repos in a list format consistent with the GitHub repos tab. Shows: repo name, owner, description, language badge, star count.

### Default tab behavior

- Default tab is "Your Vault" (was "Repositories")
- If vault has 0 results, show empty state with hint to try GitHub tabs
- Tab counts are not shown (vault count would require a separate query, GitHub counts come from API)

## Constraints

- Vault search is local only — searches repos the user has saved/starred/imported
- No changes to the vault's search capability (already searches name, fullName, description, owner)
- No rate limit impact — vault search doesn't use GitHub API
