import "@testing-library/jest-dom/vitest";
// Load .env so tests that touch the libsql-backed Prisma client get DATABASE_URL.
// prisma.config.ts relies on dotenv/config for CLI flows; we mirror that for vitest.
import "dotenv/config";

// Mock environment variables for tests
process.env.AI_ENCRYPTION_KEY = "test-encryption-key-32-bytes-xx";
