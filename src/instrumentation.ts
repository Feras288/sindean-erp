export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertProductionRuntimeConfiguration } = await import(
      "@/lib/runtime/production-boot-guard"
    );
    assertProductionRuntimeConfiguration();

    // P1: background retry of pending cross-screen projection jobs (never during `next build`).
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { startOutboxWorker } = await import("@/lib/runtime/outbox-worker");
      await startOutboxWorker();
    }
  }
}
