import { describe, it, expect, beforeEach } from "vitest";
import { encrypt, decrypt, isEncryptionConfigured } from "../encryption";

describe("encryption", () => {
  beforeEach(() => {
    process.env.AI_ENCRYPTION_KEY = "test-encryption-key-32-bytes-xx";
  });

  it("encrypts and decrypts a string round-trip", () => {
    const plaintext = "sk-my-secret-api-key-12345";
    const ciphertext = encrypt(plaintext);
    expect(ciphertext).not.toBe(plaintext);
    expect(ciphertext).toContain(":");
    expect(decrypt(ciphertext)).toBe(plaintext);
  });

  it("returns empty string for empty input", () => {
    expect(encrypt("")).toBe("");
    expect(decrypt("")).toBe("");
  });

  it("produces different ciphertext each time (random IV)", () => {
    const plaintext = "test-key";
    const a = encrypt(plaintext);
    const b = encrypt(plaintext);
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe(plaintext);
    expect(decrypt(b)).toBe(plaintext);
  });

  it("throws on invalid ciphertext format", () => {
    expect(() => decrypt("not-valid")).toThrow("Invalid encrypted format");
  });

  it("throws when AI_ENCRYPTION_KEY is not set", () => {
    delete process.env.AI_ENCRYPTION_KEY;
    expect(() => encrypt("test")).toThrow("AI_ENCRYPTION_KEY");
  });

  it("isEncryptionConfigured returns true when key is set", () => {
    expect(isEncryptionConfigured()).toBe(true);
  });

  it("isEncryptionConfigured returns false when key is missing", () => {
    delete process.env.AI_ENCRYPTION_KEY;
    expect(isEncryptionConfigured()).toBe(false);
  });
});
