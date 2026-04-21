/**
 * Shared test-DB helpers for Phase 16+ sync tests.
 *
 * All sync tests share the dev.db file (same as Plan 01) but isolate by
 * creating throwaway User + Repo rows with random IDs. seedRepo() returns
 * the repoId callers scope their rows to; cleanupRepo() tears down the
 * whole dependency chain via the cascade deletes configured in the schema.
 */
import { prisma, pragmasApplied } from "@/lib/prisma";

let ready: Promise<void> | null = null;

export function ensureReady(): Promise<void> {
  if (!ready) ready = pragmasApplied.then(() => undefined);
  return ready;
}

export async function seedRepo(prefix = "t16p02"): Promise<{
  userId: string;
  repoId: string;
}> {
  await ensureReady();
  const salt = Math.random().toString(36).slice(2, 10);
  const user = await prisma.user.create({
    data: {
      email: `${prefix}-${salt}@test.local`,
      name: `${prefix}-user-${salt}`,
    },
  });
  const repo = await prisma.repo.create({
    data: {
      githubId: Math.floor(Math.random() * 2_000_000_000),
      fullName: `${prefix}/${salt}`,
      name: salt,
      owner: prefix,
      url: `https://github.com/${prefix}/${salt}`,
      userId: user.id,
    },
  });
  return { userId: user.id, repoId: repo.id };
}

export async function cleanupUser(userId: string): Promise<void> {
  // Cascade delete: User -> Repo -> Commit/Branch/etc + SyncJob + SyncState.
  await prisma.user.delete({ where: { id: userId } }).catch(() => {});
}
