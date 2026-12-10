import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../src/generated/prisma/client";
import { E2E_DATABASE_URL } from "./database";

/** A Prisma client for the end-to-end database, for seeding and cleaning it up. */
export function createE2EClient() {
  return new PrismaClient({ adapter: new PrismaLibSql({ url: E2E_DATABASE_URL }) });
}
