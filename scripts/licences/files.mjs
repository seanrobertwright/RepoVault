import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LICENCE = /^(licen[cs]e|copying)(?!.*\.[cm]?[jt]s$)/i;
const NOTICE = /^(notice|copyright|third[-_ ]?party)/i;

/** The licences of packages that come without a licence file, from their repositories. */
const TEXTS = join(import.meta.dirname, "texts");

/** @param {string} text */
const tidy = (text) => text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").trim();

/**
 * The text of a package's licence files, followed by its notices about code from others.
 * A package without a licence file needs one in texts/, named after it or its scope.
 *
 * @param {string} name
 * @param {string} folder
 * @param {RegExp} [preferred] Use only the licence files whose names match, if any do.
 */
export function licenceText(name, folder, preferred) {
  const files = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
  const all = files.filter((file) => LICENCE.test(file));
  const some = preferred ? all.filter((file) => preferred.test(file)) : [];
  const licences = (some.length > 0 ? some : all).map((file) => join(folder, file));
  if (licences.length === 0) {
    const text = [name, name.split("/")[0]]
      .map((key) => join(TEXTS, `${key.replace("/", "__")}.txt`))
      .find((file) => existsSync(file));
    if (!text) {
      throw new Error(
        `${name} has no licence file. Add the one from its repository to scripts/licences/texts.`,
      );
    }
    licences.push(text);
  }
  const notices = files.filter((file) => NOTICE.test(file)).map((file) => join(folder, file));
  return [...licences, ...notices].map((file) => tidy(readFileSync(file, "utf8"))).join("\n\n");
}
