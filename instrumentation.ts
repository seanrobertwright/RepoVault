/**
 * Next.js 16 instrumentation hook — called once per Node runtime boot.
 *
 * Per Pitfall 6: this file MUST live at the repo root (not under `src/`).
 * Next.js with `srcDir` enabled will pick up `src/instrumentation.ts`, but
 * the root location is the canonical path and is required for the recovery
 * sweep to run on every deployment (`pm2 reload`, container restart, etc.).
 *
 * Three responsibilities, in this order:
 *   1. Sweep orphaned `SyncJob` rows — Plan 16-04, Pitfall 7: if the server
 *      died mid-sync, `queueMicrotask(runSync)` is gone but the `running`
 *      row is still there. Mark it `failed` so the UI shows a Retry button.
 *   2. Delete commit classifications that got stuck, so they are retried.
 *   3. Start the OpenTelemetry + Langfuse + Anthropic SDK instrumentation, if
 *      both Langfuse keys are set.
 */
export async function register() {
  // Only instrument in Node.js runtime (not Edge). This hook runs once per
  // process boot, before any route handler or background task.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // ---------------------------------------------------------------------
  // 1. Sync-worker orphan recovery (Plan 16-04, SYNC-07).
  // ---------------------------------------------------------------------
  try {
    const { recoverOrphanedJobs } = await import(
      "@/lib/graph/sync/recovery"
    );
    await recoverOrphanedJobs();
  } catch (err) {
    // Recovery failures should NOT block server boot — log and continue.
    console.error("instrumentation.register recovery error:", err);
  }

  // ---------------------------------------------------------------------
  // 2. Classifier watchdog (Plan 17-02) — delete CommitClassification
  // rows stuck in status='classifying' for over an hour, so the next
  // runClassifier pass retries them from a clean slate.
  // ---------------------------------------------------------------------
  try {
    const { resetStuckClassifications } = await import(
      "@/lib/graph/classifier/watchdog"
    );
    await resetStuckClassifications();
  } catch (err) {
    console.error(
      "instrumentation.register resetStuckClassifications error:",
      err
    );
  }

  // ---------------------------------------------------------------------
  // 3. OpenTelemetry / Langfuse / Anthropic SDK patching. Without keys, the span
  // processor still sends every prompt and reply, to cloud.langfuse.com by default.
  // So nothing starts until both keys are set.
  // ---------------------------------------------------------------------
  if (!process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return;
  try {
    const { NodeSDK } = await import("@opentelemetry/sdk-node");
    const { LangfuseSpanProcessor } = await import("@langfuse/otel");
    const { AnthropicInstrumentation } = await import(
      "@arizeai/openinference-instrumentation-anthropic"
    );
    const Anthropic = (await import("@anthropic-ai/sdk")).default;

    // Patch Anthropic SDK globally before any route handler creates a client.
    const anthropicInstrumentation = new AnthropicInstrumentation();
    anthropicInstrumentation.manuallyInstrument(Anthropic);

    const sdk = new NodeSDK({
      spanProcessors: [new LangfuseSpanProcessor()],
      instrumentations: [anthropicInstrumentation],
    });

    sdk.start();
  } catch (err) {
    console.error("instrumentation.register otel error:", err);
  }
}
