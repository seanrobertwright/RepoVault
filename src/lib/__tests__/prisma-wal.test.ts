// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { prisma, pragmasApplied } from "@/lib/prisma";

/**
 * DATA-03: Every Prisma client boot applies journal_mode=WAL,
 * synchronous=NORMAL, busy_timeout=5000. Validated via runtime PRAGMA
 * queries issued through the same Prisma client the rest of the app uses.
 */
describe("SQLite PRAGMAs (DATA-03)", () => {
  beforeAll(async () => {
    // Wait for the fire-and-forget pragma-application promise from
    // createPrismaClient() to resolve before issuing PRAGMA queries.
    await pragmasApplied;
  });

  it("applies journal_mode=WAL", async () => {
    const rows = await prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      "PRAGMA journal_mode;"
    );
    expect(rows[0].journal_mode.toLowerCase()).toBe("wal");
  });

  it("applies synchronous=NORMAL (1)", async () => {
    const rows = await prisma.$queryRawUnsafe<Array<{ synchronous: number }>>(
      "PRAGMA synchronous;"
    );
    expect(rows[0].synchronous).toBe(1); // SQLite code for NORMAL
  });

  it("applies busy_timeout=5000", async () => {
    const rows = await prisma.$queryRawUnsafe<Array<{ timeout: number }>>(
      "PRAGMA busy_timeout;"
    );
    expect(rows[0].timeout).toBe(5000);
  });
});
