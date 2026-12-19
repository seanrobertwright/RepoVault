/**
 * Next.js 16 instrumentation hook — called once per Node runtime boot.
 *
 * Per Pitfall 6: this file MUST live at the repo root (not under `src/`).
 * Next.js with `srcDir` enabled will pick up `src/instrumentation.ts`, but
 * the root location is the canonical path.
 *
 * It starts the OpenTelemetry + Langfuse + Anthropic SDK instrumentation, if
 * both Langfuse keys and its address are set. Commit classification, and cleaning
 * up after it, are in the Rust server.
 */
export async function register() {
  // Only instrument in Node.js runtime (not Edge). This hook runs once per
  // process boot, before any route handler or background task.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // ---------------------------------------------------------------------
  // OpenTelemetry / Langfuse / Anthropic SDK patching. Without keys, the span
  // processor still sends every prompt and reply, and without an address it sends
  // them to cloud.langfuse.com. So nothing starts until both keys and the address
  // are set, as in the Rust backend.
  // ---------------------------------------------------------------------
  if (
    !process.env.LANGFUSE_PUBLIC_KEY ||
    !process.env.LANGFUSE_SECRET_KEY ||
    !process.env.LANGFUSE_BASE_URL
  )
    return;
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
