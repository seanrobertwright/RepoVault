/**
 * An address of this app for TanStack Router's `href` option, which reads "$name"
 * in a path as a route parameter. A file can have that name, so escape the dollar.
 */
export function literalHref(href: string): string {
  const [path] = href.split(/[?#]/, 1);
  return path.replaceAll("$", "%24") + href.slice(path.length);
}
