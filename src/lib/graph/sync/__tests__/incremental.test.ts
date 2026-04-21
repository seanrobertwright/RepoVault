// @vitest-environment node
import { describe, it, expect } from "vitest";
import { isStale } from "@/lib/graph/sync/probe";

/**
 * Integration check on the SYNC-05 staleness gate that Plan 04's
 * orchestrator will use: the `isStale(syncState, pushedAt)` predicate
 * should both (a) always admit a first sync and (b) skip when the
 * server hasn't pushed since the last successful incremental run.
 */
describe("incremental-sync staleness gate (SYNC-05)", () => {
  it("admits sync when lastIncrementalAt is a day ago and pushedAt is now", () => {
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
    const now = new Date();
    expect(isStale({ lastIncrementalAt: dayAgo }, now)).toBe(true);
  });

  it("skips sync when lastIncrementalAt is now and pushedAt is an hour ago", () => {
    const now = new Date();
    const hourAgo = new Date(now.getTime() - 3600 * 1000);
    expect(isStale({ lastIncrementalAt: now }, hourAgo)).toBe(false);
  });

  it("admits sync on first run (lastIncrementalAt=null) regardless of pushedAt", () => {
    expect(isStale({ lastIncrementalAt: null }, new Date(0))).toBe(true);
  });
});
