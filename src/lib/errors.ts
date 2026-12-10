/** The message of a caught value, or `fallback` when it has none. */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Whether a caught value is a Prisma error with this code, such as `P2002`. */
export function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === code
  );
}
