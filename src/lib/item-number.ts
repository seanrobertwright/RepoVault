/**
 * The number that part of an address gives an issue, pull request, workflow, run or
 * job. Null when GitHub could not have given any item that number.
 */
export function parseItemNumber(text: string): number | null {
  const number = /^[1-9]\d*$/.test(text) ? Number(text) : null;
  return Number.isSafeInteger(number) ? number : null;
}
