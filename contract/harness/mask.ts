/**
 * Makes recorded responses and database changes the same on every run, and safe
 * to commit. `createMask` hides IDs and timestamps. `scrub` removes tokens,
 * personal data and the text of stack traces.
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** The exact form of a timestamp in each place. A port that writes another form fails. */
const TIMESTAMP = {
  response: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
  database: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}\+00:00$/,
};

/**
 * How far a backend's clock may run ahead of the suite's. A backend reads the time with
 * another call than Node does, which can be a few milliseconds ahead on Windows.
 */
const CLOCK_SKEW_MS = 1000;

/**
 * What a column's SQLite default `CURRENT_TIMESTAMP` writes, in UTC to the second. It is
 * masked under its own name, so a port that writes the other form still fails.
 */
const SQLITE_TIMESTAMP = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/;

const ID_FIELD = /^id$|Id$|_id$/;
/**
 * Fields that end in "Id" but hold a fixed name, so a case must see their value: a security
 * check's name, and the file path or issue number of a repo's content in AI search.
 */
const NAME_FIELD = /^(testId|contentId|content_id)$/;
/** An ID made of a repo's GitHub name, such as `github:acme/gadget`, which is the same on every run. */
const GITHUB_NAME_ID = /^github:[^/\s]+\/[^/\s]+$/;
/** The ID of an AI provider, which names it. */
const PROVIDER_ID =
  /^(none|anthropic|openai-compat|openrouter|local|gemini|codex-cli|gemini-cli|claude-cli|github-copilot)$/;
const SECRET_FIELD = /^(access_token|refresh_token|id_token|sessionToken|token_hash|apiKey|api_key)$/;
/** Values that sign-in makes at random, in the address it sends the browser to. */
const RANDOM_PARAMETER = /([?&](?:state|code_challenge)=)[^&]+/g;

const TOKENS = [
  /\bgh[a-z]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g,
];
/** The value of each cookie in a `set-cookie` header. A cookie being cleared has none. */
const COOKIE_VALUE = /(^|,\s*)([^=;,\s]+)=[^;,]+/g;
/** Addresses at example.com are reserved for documentation, so they belong to nobody. */
const EMAIL = /[\w.+-]+@(?!example\.com\b)[\w-]+(\.[\w-]+)+/g;

/** Applies `replace` to every string in a JSON value. `field` is the nearest object key. */
function mapStrings(value: Json, replace: (text: string, field: string) => string, field = ""): Json {
  if (typeof value === "string") return replace(value, field);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, replace, field));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, mapStrings(item, replace, key)]),
  );
}

/** The value of text that holds a JSON list or object, as some columns do. */
function parseJsonText(text: string): Json | undefined {
  if (!/^[[{]/.test(text)) return undefined;
  try {
    return JSON.parse(text) as Json;
  } catch {
    return undefined;
  }
}

export function scrub(value: Json): Json {
  return mapStrings(value, (text, field) => {
    if (text !== "" && SECRET_FIELD.test(field)) return "<token>";
    // A stack trace names folders on the machine that ran the server, so only its presence is kept.
    if (text !== "" && field === "stack") return "<stack trace>";
    if (/^set-cookie$/i.test(field)) return text.replace(COOKIE_VALUE, "$1$2=<token>");
    if (/^location$/i.test(field)) text = text.replace(RANDOM_PARAMETER, "$1<random>");
    const withoutTokens = TOKENS.reduce((result, token) => result.replace(token, "<token>"), text);
    return withoutTokens.replace(EMAIL, "<email>");
  });
}

/**
 * Returns a function that masks the values of one case. Use the same function for
 * its response and its database changes, so a new ID gets one number in both.
 */
export function createMask(options: {
  seededIds: ReadonlySet<string>;
  startedAt: number;
  finishedAt: number;
}) {
  const newIds = new Map<string, string>();

  const mask = (value: Json, place: keyof typeof TIMESTAMP): Json =>
    mapStrings(value, (text, field) => {
      if (options.seededIds.has(text)) return `<id:${text}>`;
      const nested = parseJsonText(text);
      // JSON has no date type, so its timestamps look the same in a column and in a response.
      if (nested !== undefined) return JSON.stringify(mask(nested, "response"));
      if (text !== "" && ID_FIELD.test(field) && !NAME_FIELD.test(field) && !GITHUB_NAME_ID.test(text) && !PROVIDER_ID.test(text)) {
        if (!newIds.has(text)) newIds.set(text, `<id:new-${newIds.size + 1}>`);
        return newIds.get(text)!;
      }
      if (TIMESTAMP[place].test(text)) return `<time:${when(Date.parse(text), options.startedAt)}>`;
      if (place === "database" && SQLITE_TIMESTAMP.test(text)) {
        // It has no milliseconds, so the second the case started in counts as now.
        const time = Date.parse(`${text.replace(" ", "T")}Z`);
        return `<sqlite-time:${when(time, Math.floor(options.startedAt / 1000) * 1000)}>`;
      }
      return text;
    });
  const when = (time: number, startedAt: number) => {
    if (time < startedAt) return "earlier";
    return time <= options.finishedAt + CLOCK_SKEW_MS ? "now" : "later";
  };
  return mask;
}
