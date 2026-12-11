// Decides whether a package's licence fits policy.json, which holds the allowlist and
// the exceptions to it. An exception covers one package, or a group whose names start the
// same way ("lightningcss*"), under exactly one licence. It must say why.

/**
 * @typedef {{ licence: string | null, reason?: string }} Exception
 * @typedef {{ allowed: string[], exceptions: Record<"npm" | "rust", Record<string, Exception>> }} Policy
 */

/**
 * Whether the policy accepts an npm package's licence, and the name of the exception that it
 * needs for that, if it needs one.
 *
 * @param {Policy} policy
 * @param {string} name
 * @param {string | null} licence
 * @returns {{ accepted: boolean, exception?: string }}
 */
export function checkNpmLicence({ allowed, exceptions }, name, licence) {
  if (licence !== null && isAllowed(licence, allowed)) return { accepted: true };
  const exception = findException(exceptions.npm, name, licence);
  return { accepted: exception !== undefined, exception };
}

/**
 * An exception without a reason doesn't count.
 *
 * @param {Exception} exception
 */
export const hasReason = ({ reason }) => Boolean(reason?.trim());

/**
 * Whether the terms of an SPDX expression can be met with only these licences. Of "A OR B"
 * one is enough, and "A AND B" needs both. Anything it can't read is refused.
 *
 * @param {string} expression
 * @param {string[]} allowed
 */
function isAllowed(expression, allowed) {
  const tokens = expression.match(/[()]|[^\s()]+/g) ?? [];
  let next = 0;

  const term = () => {
    const token = tokens[next++];
    if (token === "(") {
      const inner = either();
      if (tokens[next++] !== ")") throw new SyntaxError(expression);
      return inner;
    }
    if (!token || token === ")" || token === "AND" || token === "OR") throw new SyntaxError(expression);
    return allowed.includes(token);
  };
  const both = () => {
    let met = term();
    while (tokens[next] === "AND") {
      next++;
      met = term() && met;
    }
    return met;
  };
  const either = () => {
    let met = both();
    while (tokens[next] === "OR") {
      next++;
      met = both() || met;
    }
    return met;
  };

  try {
    const met = either();
    return met && next === tokens.length;
  } catch {
    return false;
  }
}

/**
 * The name of the exception that covers a package, if one does.
 *
 * @param {Record<string, Exception>} exceptions
 * @param {string} name
 * @param {string | null} licence
 */
function findException(exceptions, name, licence) {
  return Object.keys(exceptions).find((key) => {
    const covers = key.endsWith("*") ? name.startsWith(key.slice(0, -1)) : name === key;
    return covers && exceptions[key].licence === licence && hasReason(exceptions[key]);
  });
}
