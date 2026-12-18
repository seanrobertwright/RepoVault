/**
 * Files that a golden file can't hold as they are. A PDF or Word file holds the time it
 * was made, so its bytes differ on every run, and the two backends lay it out with
 * different libraries. A golden file names its kind, after checking that its first bytes
 * are that kind's. The Rust server's tests in `crates/server/tests/exports.rs` compare the
 * text inside these files with the files that Next.js made.
 */

const KINDS: { name: string; contentType: string; start: string }[] = [
  { name: "pdf", contentType: "application/pdf", start: "%PDF-" },
  {
    name: "docx",
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    start: "PK\u0003\u0004",
  },
];

/** `<pdf>` or `<docx>` for such a file, `<not a pdf>` when its bytes are something else, and `undefined` for text. */
export function describeFile(contentType: string, bytes: Uint8Array): string | undefined {
  const kind = KINDS.find((candidate) => contentType.split(";")[0].trim() === candidate.contentType);
  if (kind === undefined) return undefined;
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, kind.start.length));
  return start === kind.start ? `<${kind.name}>` : `<not a ${kind.name}>`;
}
