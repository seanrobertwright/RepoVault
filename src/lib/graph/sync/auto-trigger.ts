/**
 * shouldAutoSync — the gating helper Phase 19 will call on graph-tab open.
 *
 * Reads `UserSettings.graphStalenessMs` and compares
 * `SyncState.lastIncrementalAt` to `now - graphStalenessMs`.
 *
 * Honors the "Never" sentinel from CONTEXT.md §Staleness settings surface:
 *   - `graphStalenessMs === 0` means "never auto-sync" — returns false
 *     regardless of SyncState freshness.
 *   - Missing `UserSettings` row falls back to the schema default
 *     (`300_000` ms — 5 minutes), NOT to Never.
 *
 * IMPORTANT: Manual POST `/api/sync/repo/[owner]/[name]` does NOT call this
 * helper — manual triggers always run. This is the auto-trigger gate ONLY.
 */
import { prisma } from "@/lib/prisma";

const DEFAULT_STALENESS_MS = 300_000; // mirrors UserSettings.graphStalenessMs @default

export async function shouldAutoSync(
  userId: string,
  owner: string,
  name: string
): Promise<boolean> {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { graphStalenessMs: true },
  });
  // Missing UserSettings row → fall back to schema default (NOT to Never)
  const stalenessMs = settings?.graphStalenessMs ?? DEFAULT_STALENESS_MS;

  // The "Never" sentinel from CONTEXT.md §Staleness settings surface.
  if (stalenessMs === 0) return false;

  const fullName = `${owner}/${name}`;
  const repo = await prisma.repo.findFirst({
    where: { fullName, userId },
    select: { id: true },
  });
  if (!repo) return false;

  const syncState = await prisma.syncState.findUnique({
    where: { repoId: repo.id },
    select: { lastIncrementalAt: true },
  });
  // Never synced → must auto-sync.
  if (!syncState?.lastIncrementalAt) return true;

  const ageMs = Date.now() - syncState.lastIncrementalAt.getTime();
  return ageMs > stalenessMs;
}
