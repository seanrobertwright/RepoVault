import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { DEFAULT_OPENROUTER_KEY, MASTER_KEY } from "./rust-backend";

/**
 * The API keys of the seeded AI settings, and the keys that encrypt them. Golden files
 * never show them: the upstream stubs check them instead.
 */
export const AI_KEYS = {
  ada: "ada-anthropic-key",
  bob: "bob-openai-key",
  /** What the Rust server gets from `OPENROUTER_API_KEY`, for anyone without a key of their own. */
  openRouterDefault: DEFAULT_OPENROUTER_KEY,
} as const;

/** AES-256-GCM with a 16-byte IV, stored as the IV, the tag and the value in Base64. */
function encrypt(key: Buffer, value: string): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64")).join(":");
}

/** The key the Rust server derives from the master key for the credentials it stores. */
const fieldKey = () =>
  Buffer.from(hkdfSync("sha256", Buffer.from(MASTER_KEY, "hex"), Buffer.alloc(0), "repovault/field-encryption", 32));

/** A key as the Rust server stores it: under the key it derives from the master key. */
export const encryptedForRust = (value: string) => encrypt(fieldKey(), value);

/** What the Rust server stored encrypted, such as a GitHub token, in plain text. */
export function decryptedByRust(stored: string): string {
  const [iv, tag, encrypted] = stored.split(":").map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", fieldKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
