import { notFound, type ParsedLocation } from "@tanstack/react-router";
import { parseCodeAddress } from "@/lib/repo-code-address";

/**
 * The branch and path in the address of a file or file tree page. It reads the
 * address itself, because the router's parameters no longer tell a slash in a branch
 * name from one between folders.
 */
export function codeAddress({ pathname }: ParsedLocation) {
  // "/owner/repo/blob/..." splits into "", owner, repo, "blob" and the rest.
  const address = parseCodeAddress(pathname.split("/").slice(4));
  if (!address) throw notFound();
  return address;
}
