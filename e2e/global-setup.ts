import { seedTestUser } from "./auth-setup";

export default async function globalSetup() {
  await seedTestUser();
  console.log("[e2e] Test user and session seeded");
}
