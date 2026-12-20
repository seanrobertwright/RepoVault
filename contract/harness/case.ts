import type { KINDS } from "./kinds.mjs";
import type { Json } from "./mask";
import type { Stub } from "./upstream";

export type Kind = (typeof KINDS)[number];

export interface ContractCase {
  /** The method and route it covers, for example "GET /api/tags". */
  handler: string;
  kind: Kind;
  /** What is special about it. Also the name of its golden file. */
  name: string;
  /** Defaults to user-ada. A signed-out case has no user. */
  as?: "user-ada" | "user-bob";
  /** The path to request, with query parameters. */
  path: string;
  json?: Json;
  /** A body that isn't JSON. */
  text?: string;
  /**
   * Headers that replace the ones the suite sends, such as another `cookie` or `origin`.
   * `null` leaves the header out.
   */
  headers?: Record<string, string | null>;
  /** SQL run after the seed, for state that only this case needs. */
  sql?: string[];
  /** The requests the handler makes to other services. Any other request fails the case. */
  upstream?: Stub[];
  /**
   * For a request that starts work in the background, such as a scan: SQL that returns
   * rows while the work is still going. The suite reads the database once it returns none,
   * and still none half a second later.
   */
  settled?: string;
  /** Columns whose values differ on every run, such as how long a scan took. */
  varies?: string[];
  /**
   * Files in the servers' home folder, by their paths in it, for the local skills scan.
   * The folder is emptied before every case.
   */
  home?: Record<string, string>;
}

/** The path of the case's golden file, without its extension. */
export function goldenName(area: string, { handler, name }: ContractCase): string {
  const slug = (text: string) =>
    text
      .toLowerCase()
      .replaceAll("'", "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return `${area}/${slug(handler.replace(" /api/", " "))}/${slug(name)}`;
}

/** Whether the handler's route has the shape of this path. */
export function servesPath(handler: string, path: string): boolean {
  const route = handler.slice(handler.indexOf(" ") + 1).split("/");
  const segments = path.split("?")[0].split("/");
  return (
    route.length === segments.length &&
    route.every((part, index) => (part.startsWith("[") ? segments[index] !== "" : part === segments[index]))
  );
}
