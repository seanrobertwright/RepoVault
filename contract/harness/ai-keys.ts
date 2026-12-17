import { createCipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { DEFAULT_OPENROUTER_KEY, MASTER_KEY } from "./rust-backend";

/**
 * The API keys of the seeded AI settings, and the keys that encrypt them. Golden files
 * never show them: the upstream stubs check them instead.
 */
export const AI_KEYS = {
  /** In the one row of settings that everyone shared before keys had owners. */
  shared: "shared-anthropic-key",
  ada: "ada-anthropic-key",
  bob: "bob-openai-key",
  /** What the Rust server gets from `OPENROUTER_API_KEY`, for anyone without a key of their own. */
  openRouterDefault: DEFAULT_OPENROUTER_KEY,
} as const;

/** `AI_ENCRYPTION_KEY`, which the Next.js server encrypts AI keys with. */
export const OLD_AI_ENCRYPTION_KEY = "contract-ai-encryption-key";

/** AES-256-GCM with a 16-byte IV, stored as the IV, the tag and the value in Base64. */
function encrypt(key: Buffer, value: string): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64")).join(":");
}

/** A key as the Next.js server stores it: under the SHA-256 of `AI_ENCRYPTION_KEY`. */
export const encryptedForNext = (value: string) =>
  encrypt(createHash("sha256").update(OLD_AI_ENCRYPTION_KEY).digest(), value);

/** A key as the Rust server stores it: under the key it derives from the master key. */
export const encryptedForRust = (value: string) =>
  encrypt(
    Buffer.from(
      hkdfSync("sha256", Buffer.from(MASTER_KEY, "hex"), Buffer.alloc(0), "repovault/field-encryption", 32),
    ),
    value,
  );
