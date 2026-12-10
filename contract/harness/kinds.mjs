/**
 * The cases every handler needs. coverage.mjs checks that each one is there.
 * It runs in plain Node, so this list can't be in a TypeScript file.
 */
export const KINDS = /** @type {const} */ (["success", "signed-out", "other-user", "bad-input"]);
