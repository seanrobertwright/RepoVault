import backends from "../../backends.json";

export type Owner = "next" | "rust";

/** The backend that owns an address, from backends.json: the first prefix it starts with. */
export function ownerOf(path: string): Owner {
  const route = backends.routes.find(({ prefix }) => path.startsWith(prefix));
  if (!route) throw new Error(`backends.json names no backend for ${path}`);
  return route.backend as Owner;
}

/** Sends each address to the server of the backend that owns it. */
export function urlFor(servers: Record<Owner, string>, path: string): string {
  return `${servers[ownerOf(path)]}${path}`;
}
