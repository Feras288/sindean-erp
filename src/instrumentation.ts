export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertProductionRuntimeConfiguration } = await import(
      "@/lib/runtime/production-boot-guard"
    );
    assertProductionRuntimeConfiguration();
  }
}
