// Reads the prefixes in backends.json. The Vite development server, the contract suite
// and contract/coverage.mjs all use this, so they agree on which backend owns an address.
//
// A prefix matches whole parts of an address: `/api/tags` matches `/api/tags`,
// `/api/tags/1` and `/api/tags?id=1`, but not `/api/tagsets`. A prefix that ends with `/`
// matches anything below it. A `*` stands for one part, such as the ID in
// `/api/repos/*/tags`.

/** A regular expression, as text, for the addresses that a prefix matches. */
export function prefixPattern(prefix) {
  const parts = prefix
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
    .join("[^/?#]+");
  return prefix.endsWith("/") ? `^${parts}` : `^${parts}(?=$|[/?#])`;
}

/** The backend that owns an address: that of the first prefix it matches, or undefined. */
export function ownerOf(routes, path) {
  return routes.find(({ prefix }) => new RegExp(prefixPattern(prefix)).test(path))?.backend;
}
