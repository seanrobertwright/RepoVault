import { describe, it, expect } from "vitest";
import {
  AVATAR_HOST,
  avatarUrlFor,
  isAllowedAvatarUrl,
  initialsFor,
} from "./avatar-url";

// SSRF / tracking-pixel guard (threat model T-24-04-01). The avatar URL is
// hard-constructed from Commit.authorLogin and MUST pass the host allowlist
// before any Assets.load — no user-supplied URL is ever fetched. The reject
// cases below are the load-bearing security assertions (RESEARCH Security Domain).
// Pixi-free so it runs in jsdom (RESEARCH Pitfall 5).

describe("avatarUrlFor", () => {
  it("builds the fixed host + ?s=32 URL for a simple login", () => {
    expect(avatarUrlFor("octocat")).toBe(
      "https://avatars.githubusercontent.com/octocat?s=32"
    );
  });

  it("URL-encodes the login instead of concatenating it raw", () => {
    expect(avatarUrlFor("a b")).toBe(
      "https://avatars.githubusercontent.com/a%20b?s=32"
    );
    expect(avatarUrlFor("a/b")).toBe(
      "https://avatars.githubusercontent.com/a%2Fb?s=32"
    );
  });

  it("keeps a host-smuggling login on the fixed host (encoded, not smuggled)", () => {
    // A crafted login that tries to break out of the path stays on AVATAR_HOST.
    for (const login of ["@evil.com", "../../evil.com", "x?y=z", "a#b"]) {
      const url = avatarUrlFor(login);
      expect(new URL(url).hostname).toBe(AVATAR_HOST);
      expect(isAllowedAvatarUrl(url)).toBe(true);
    }
  });
});

describe("isAllowedAvatarUrl", () => {
  it("accepts only https URLs on the exact avatar host", () => {
    expect(
      isAllowedAvatarUrl("https://avatars.githubusercontent.com/octocat?s=32")
    ).toBe(true);
  });

  it("rejects other hosts, non-https schemes, suffix spoofs and malformed input", () => {
    expect(isAllowedAvatarUrl("https://evil.example.com/x.png")).toBe(false);
    expect(isAllowedAvatarUrl("http://avatars.githubusercontent.com/x")).toBe(false);
    expect(isAllowedAvatarUrl("javascript:alert(1)")).toBe(false);
    // Suffix / substring spoof must NOT match a strict hostname check.
    expect(
      isAllowedAvatarUrl("https://avatars.githubusercontent.com.evil.com/x")
    ).toBe(false);
    expect(
      isAllowedAvatarUrl("https://notavatars.githubusercontent.com/x")
    ).toBe(false);
    expect(isAllowedAvatarUrl("")).toBe(false);
    expect(isAllowedAvatarUrl("not a url")).toBe(false);
  });
});

describe("initialsFor", () => {
  it("derives up to two uppercase initials from the name words", () => {
    expect(initialsFor("Ada Lovelace")).toBe("AL");
    expect(initialsFor("grace brewster murray hopper")).toBe("GB");
  });

  it("uses a single initial for a one-word name", () => {
    expect(initialsFor("cher")).toBe("C");
  });

  it("returns a safe placeholder for empty / whitespace / non-string and never throws", () => {
    expect(initialsFor("")).toBe("?");
    expect(initialsFor("   ")).toBe("?");
    // @ts-expect-error — exercising the runtime non-string guard
    expect(initialsFor(null)).toBe("?");
    // @ts-expect-error — exercising the runtime non-string guard
    expect(initialsFor(undefined)).toBe("?");
  });
});
