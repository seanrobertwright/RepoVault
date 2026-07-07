// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const findFirstMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    account: {
      findFirst: (...args: unknown[]) => findFirstMock(...args),
    },
  },
  pragmasApplied: Promise.resolve(),
}));

vi.mock("next-auth", () => ({
  default: () => ({
    handlers: {},
    auth: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("next-auth/providers/github", () => ({
  default: vi.fn(() => ({})),
}));

vi.mock("@auth/prisma-adapter", () => ({
  PrismaAdapter: vi.fn(() => ({})),
}));

import { getGitHubAccessToken } from "./auth";

describe("getGitHubAccessToken (HARD-08)", () => {
  beforeEach(() => {
    findFirstMock.mockReset();
  });

  it("resolves the GitHub access token for a user", async () => {
    findFirstMock.mockResolvedValue({ access_token: "gho_test" });

    const token = await getGitHubAccessToken("u1");

    expect(token).toBe("gho_test");
    expect(findFirstMock).toHaveBeenCalledWith({
      where: { userId: "u1", provider: "github" },
      select: { access_token: true },
    });
  });

  it("returns null when there is no linked GitHub account", async () => {
    findFirstMock.mockResolvedValue(null);

    const token = await getGitHubAccessToken("u2");

    expect(token).toBeNull();
  });
});
