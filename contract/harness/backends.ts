import backends from "../../backends.json";
import { ownerOf as ownerOfPath } from "../../backends.mjs";

export type Owner = "next" | "rust";

/** The backend that owns an address, from backends.json: that of the first prefix it matches. */
export function ownerOf(path: string): Owner {
  const owner = ownerOfPath(backends.routes, path);
  if (!owner) throw new Error(`backends.json names no backend for ${path}`);
  return owner as Owner;
}

/** Sends each address to the server of the backend that owns it. */
export function urlFor(servers: Record<Owner, string>, path: string): string {
  return `${servers[ownerOf(path)]}${path}`;
}
