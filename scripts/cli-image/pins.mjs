// How Dockerfile.cli pins its programs: one `ARG NAME=value` line per pin, and for each
// program a version and the SHA-256 of its amd64 and arm64 downloads. The update script
// and the tests read and write the pins through this module only.

/** The programs Dockerfile.cli adds to the published image. */
export const PROGRAMS = /** @type {const} */ (["claude", "codex", "gh"]);

/**
 * The names of the three ARGs that pin `program`.
 * @param {string} program
 */
export function pinNames(program) {
  const prefix = program.toUpperCase();
  return { version: `${prefix}_VERSION`, amd64: `${prefix}_SHA256_AMD64`, arm64: `${prefix}_SHA256_ARM64` };
}

const ARG_LINE = /^ARG\s+([A-Z0-9_]+)=(\S+)$/gm;

/**
 * Every `ARG NAME=value` in `dockerfile`, by name.
 * @param {string} dockerfile
 * @returns {Record<string, string>}
 */
export function readArgs(dockerfile) {
  return Object.fromEntries([...dockerfile.matchAll(ARG_LINE)].map(([, name, value]) => [name, value]));
}

/**
 * `dockerfile` with the value of ARG `name` replaced by `value`. Throws when there is no
 * such line.
 * @param {string} dockerfile
 * @param {string} name
 * @param {string} value
 */
export function setArg(dockerfile, name, value) {
  if (!/^[A-Z0-9_]+$/.test(name)) throw new Error(`not an ARG name: ${name}`);
  const line = new RegExp(`^ARG\\s+${name}=\\S+$`, "m");
  if (!line.test(dockerfile)) throw new Error(`no line ARG ${name}=...`);
  return dockerfile.replace(line, () => `ARG ${name}=${value}`);
}
