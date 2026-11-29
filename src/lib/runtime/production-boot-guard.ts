import { getConfiguredAdminPin } from "@/lib/auth/mes-session";
import { getSessionSecret } from "@/lib/auth/session";
import {
  isAutoSeedDisabled,
  isDemoToolsDisabled,
  isLegacyMesEnabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";

/**
 * Fail-fast server boot validator for SINDEAN production deployments.
 *
 * Refuses to start the production Node server if strict auth is active (the default
 * in `NODE_ENV=production`) while session secrets, legacy MES PIN, or demo/auto-seed
 * flags are missing or weak.
 */
export function assertProductionRuntimeConfiguration(): void {
  // Never block `next build` static analysis/compilation phase
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }

  if (!isProductionAuthEnforced()) {
    return;
  }

  // 1. Require a cryptographically strong non-default session secret (>= 32 chars)
  getSessionSecret();

  // 2. Require a non-default MES admin PIN (>= 6 chars) only when the legacy console is enabled
  if (isLegacyMesEnabled()) {
    getConfiguredAdminPin();
  }

  // 3. In NODE_ENV=production, demo tools and runtime auto-seeding MUST be disabled
  if (process.env.NODE_ENV === "production") {
    if (!isDemoToolsDisabled()) {
      throw new Error(
        "PRODUCTION_BOOT_MISCONFIGURED: Demo tools MUST be disabled in production (set SINDEAN_DISABLE_DEMO_TOOLS=true)."
      );
    }
    if (!isAutoSeedDisabled()) {
      throw new Error(
        "PRODUCTION_BOOT_MISCONFIGURED: Automatic demo seeding MUST be disabled in production (set SINDEAN_DISABLE_AUTO_SEED=true)."
      );
    }
  }
}
