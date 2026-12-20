#!/usr/bin/env node
// Writes the update manifest, latest.json, that the desktop app reads to find a new
// version. First checks the installer's signature against the updater key's public half
// in REPOVAULT_UPDATER_PUBLIC_KEY, the one that installed apps trust, and fails if it doesn't
// verify: an update the app would refuse must never be offered.
//
// The signature is the `.sig` file that `cargo tauri signer sign` writes: a minisign
// signature, encoded in base64 as a whole. The public key is encoded the same way.
//
// Usage: node scripts/release/update-manifest.mjs <version> <installer url> <installer> <signature> <notes file> > latest.json
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const [version, url, installer, signatureFile, notesFile] = process.argv.slice(2);

function refuse(reason) {
  console.error(`No update manifest: ${reason}`);
  process.exit(1);
}

if (!notesFile) {
  refuse("usage: update-manifest.mjs <version> <installer url> <installer> <signature> <notes file>");
}
if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version)) {
  refuse(`${JSON.stringify(version)} is not a version X.Y.Z.`);
}
if (!URL.canParse(url) || new URL(url).protocol !== "https:") {
  refuse(`${JSON.stringify(url)} is not an https address.`);
}

/** The lines of a minisign file that is encoded in base64 as a whole. */
const lines = (base64) => Buffer.from(base64.trim(), "base64").toString("utf8").split("\n");

/** The Ed25519 key and key ID in the updater key's public half. */
function publicKey(base64) {
  const bytes = Buffer.from(lines(base64)[1] ?? "", "base64");
  if (bytes.length !== 42 || bytes.subarray(0, 2).toString() !== "Ed") {
    refuse("REPOVAULT_UPDATER_PUBLIC_KEY is not a Tauri updater public key.");
  }
  const key = createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: bytes.subarray(10).toString("base64url") },
    format: "jwk",
  });
  return { id: bytes.subarray(2, 10), key };
}

/** Whether `signature`, the text of a `.sig` file, signs `file` with `publicKey`. */
function verifies(file, signature, { id, key }) {
  const [, encoded, trustedLine, global] = lines(signature);
  const signed = Buffer.from(encoded ?? "", "base64");
  if (signed.length !== 74 || !trustedLine?.startsWith("trusted comment: ")) return false;
  const algorithm = signed.subarray(0, 2).toString();
  // "ED" signs the file's BLAKE2b-512 hash, which is what Tauri's CLI makes.
  const message =
    algorithm === "ED" ? createHash("blake2b512").update(file).digest() : algorithm === "Ed" ? file : null;
  if (!message || !signed.subarray(2, 10).equals(id)) return false;
  const bytes = signed.subarray(10);
  const trusted = Buffer.from(trustedLine.slice("trusted comment: ".length));
  return (
    verify(null, message, key, bytes) &&
    verify(null, Buffer.concat([bytes, trusted]), key, Buffer.from(global ?? "", "base64"))
  );
}

const key = publicKey(process.env.REPOVAULT_UPDATER_PUBLIC_KEY ?? "");
let signature;
try {
  signature = readFileSync(signatureFile, "utf8").trim();
} catch {
  refuse(`the installer has no signature at ${signatureFile}.`);
}
if (!verifies(readFileSync(installer), signature, key)) {
  refuse("the installer's signature doesn't verify with REPOVAULT_UPDATER_PUBLIC_KEY.");
}

const manifest = {
  version,
  notes: readFileSync(notesFile, "utf8").trim(),
  platforms: { "windows-x86_64": { signature, url } },
};
console.log(JSON.stringify(manifest, null, 2));
