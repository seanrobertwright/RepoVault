/**
 * Indirection so the manual classify route can dynamically resolve
 * `runClassifier` from `@/lib/graph/classifier` at RUNTIME (the classifier
 * module is implemented by Plan 17-02 and may not exist yet when this plan
 * lands in parallel). Isolating the dynamic import in its own module also
 * gives tests a clean mock target.
 */
export async function runClassifierDeferred(params: {
  repoId: string;
  userId: string;
}): Promise<void> {
  // @ts-expect-error — @/lib/graph/classifier is implemented by Plan 17-02
  // (parallel Wave 2 plan). Dynamic import resolves at runtime once 17-02
  // lands; this directive keeps Plan 17-03 building until then.
  const mod = (await import("@/lib/graph/classifier")) as {
    runClassifier: (p: { repoId: string; userId: string }) => Promise<void>;
  };
  await mod.runClassifier(params);
}
