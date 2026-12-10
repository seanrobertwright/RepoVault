import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { E2E_DATABASE_URL } from "./database";

const adapter = new PrismaLibSql({
  url: E2E_DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

export const TEST_SESSION_TOKEN = "e2e-test-session-token";
export const TEST_USER_EMAIL = "e2e@test.local";

export async function seedTestUser() {
  const user = await prisma.user.upsert({
    where: { email: TEST_USER_EMAIL },
    update: {},
    create: {
      id: "e2e-test-user",
      email: TEST_USER_EMAIL,
      name: "E2E Test User",
      githubId: "e2e-test-12345",
    },
  });

  await prisma.session.upsert({
    where: { sessionToken: TEST_SESSION_TOKEN },
    update: { expires: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    create: {
      sessionToken: TEST_SESSION_TOKEN,
      userId: user.id,
      expires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  await prisma.account.upsert({
    where: {
      provider_providerAccountId: {
        provider: "github",
        providerAccountId: "e2e-test-12345",
      },
    },
    update: {},
    create: {
      userId: user.id,
      type: "oauth",
      provider: "github",
      providerAccountId: "e2e-test-12345",
      access_token: "gho_fake_e2e_token",
    },
  });

  return user;
}

export async function cleanupTestUser() {
  await prisma.session.deleteMany({
    where: { sessionToken: TEST_SESSION_TOKEN },
  });
  await prisma.account.deleteMany({
    where: { providerAccountId: "e2e-test-12345" },
  });
  await prisma.user.deleteMany({
    where: { email: TEST_USER_EMAIL },
  });
}
