/**
 * Classifier auto-trigger hook — called by runSync at happy-path completion
 * (NOT by staleness-skip, NOT by failure paths).
 *
 * Wraps `runClassifier` in queueMicrotask so the runSync caller returns
 * before the classifier starts; errors are logged (never thrown) so a
 * classifier failure cannot mark the sync job itself as failed.
 */
import { runClassifier } from "@/lib/graph/classifier";

export function onSyncComplete(repoId: string, userId: string): void {
  queueMicrotask(() => {
    runClassifier({ repoId, userId }).catch((err) =>
      console.error("classifier auto-trigger error:", err)
    );
  });
}
