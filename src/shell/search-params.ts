// TanStack Router reads numbers, booleans and JSON out of query parameters by
// default, which rewrites addresses such as "?q=1e3". Addresses must not change,
// so every parameter stays a string (or a list of them, when repeated) until the
// route that uses it parses it.

export function parseSearch(search: string): Record<string, string | string[]> {
  const params = new URLSearchParams(search);
  return Object.fromEntries(
    [...new Set(params.keys())].map((key) => {
      const values = params.getAll(key);
      return [key, values.length > 1 ? values : values[0]];
    }),
  );
}

export function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null) params.append(key, String(item));
    }
  }
  const text = params.toString();
  return text && `?${text}`;
}
