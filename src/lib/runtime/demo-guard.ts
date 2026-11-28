import { NextResponse } from "next/server";

/**
 * SINDEAN Production Security & Demo-Tools Runtime Guards:
 *
 * 1. `SINDEAN_ENFORCE_AUTH=true` (or `NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH=true`):
 *    - Activates strict Production Auth & RBAC across `src/middleware.ts`, SSR pages, and all API routes.
 *    - Rejects unauthenticated internal API calls with HTTP `401 UNAUTHORIZED` and redirects unauthenticated
 *      browser requests to `/login`.
 *    - Strictly ignores client-supplied `?role=` / `body.role` / `userId` parameters in favor of the
 *      server-verified PostgreSQL `sindean_session` + `IamUserSession` state.
 *    - Disables automatic first-request demo seeding and fail-fast validates session secrets.
 *
 * 2. `SINDEAN_DISABLE_DEMO_TOOLS=true` (or `NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS=true`):
 *    - Neutralizes `?demo=1` / `?demo=true` across SSR pages and public tracking APIs.
 *    - Rejects `/api/auth/demo-login` with HTTP `403` (`DEMO_TOOLS_DISABLED`).
 *    - Blocks all demo simulation & demo-reset mutations (`DEMO_*`, `RESET_*DEMO*`, `SIMULATE_*`) with `403`.
 *    - Hides Demo Role Explorer & credentials on `/login` and disables client-side role preview switching.
 *
 * 3. `SINDEAN_DISABLE_AUTO_SEED=true`:
 *    - Prevents runtime `ensure*Seeded()` hooks from injecting demo fixtures into a clean production DB.
 *
 * Real operational reads/writes for authenticated authorized users are NEVER blocked by these guards.
 */

const TRUTHY_FLAGS = new Set(["1", "true", "yes", "on"]);

export const DEMO_TOOLS_DISABLED_MESSAGE_AR =
  "أدوات العرض التجريبي والمحاكاة وإعادة التعيين معطّلة في بيئة الإنتاج (SINDEAN_DISABLE_DEMO_TOOLS=true).";

function isFlagEnabled(value: string | undefined): boolean {
  return TRUTHY_FLAGS.has((value ?? "").trim().toLowerCase());
}

/**
 * Explicit opt-in override ONLY for intentional local preview of a production build.
 * NEVER overrides an explicit `SINDEAN_ENFORCE_AUTH=true`.
 */
function isExplicitProdDemoOverride(): boolean {
  if (
    isFlagEnabled(process.env.SINDEAN_ENFORCE_AUTH) ||
    isFlagEnabled(process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH)
  ) {
    return false;
  }
  return (
    isFlagEnabled(process.env.SINDEAN_ALLOW_DEMO_MODE) ||
    isFlagEnabled(process.env.NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE)
  );
}

/**
 * Fail-closed in `NODE_ENV=production`: demo tools are disabled automatically
 * unless an explicit `SINDEAN_ALLOW_DEMO_MODE=true` override is provided.
 */
export function isDemoToolsDisabled(): boolean {
  if (
    isFlagEnabled(process.env.SINDEAN_DISABLE_DEMO_TOOLS) ||
    isFlagEnabled(process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS)
  ) {
    return true;
  }
  if (process.env.NODE_ENV === "production" && !isExplicitProdDemoOverride()) {
    return true;
  }
  return false;
}

/**
 * Returns `true` when strict Production Authentication & Server-Side Session RBAC
 * enforcement is enabled.
 *
 * Fail-closed by default when `NODE_ENV=production` (missing env flags close the
 * system rather than leaving it open).
 */
export function isProductionAuthEnforced(): boolean {
  if (
    isFlagEnabled(process.env.SINDEAN_ENFORCE_AUTH) ||
    isFlagEnabled(process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH)
  ) {
    return true;
  }
  if (process.env.NODE_ENV === "production" && !isExplicitProdDemoOverride()) {
    return true;
  }
  return false;
}

/**
 * Legacy `/admin/mes` PIN console (P0-6): shared-PIN access outside IAM, so it is
 * DISABLED by default whenever strict production auth is enforced. It can only be
 * re-enabled deliberately with `SINDEAN_ENABLE_LEGACY_MES=true`.
 */
export function isLegacyMesEnabled(): boolean {
  if (isFlagEnabled(process.env.SINDEAN_ENABLE_LEGACY_MES)) return true;
  return !isProductionAuthEnforced();
}

export const LEGACY_MES_DISABLED_MESSAGE_AR =
  "وحدة MES القديمة معطّلة في بيئة الإنتاج — استخدم لوحة الإنتاج (/production-board) وشاشة المحطة (/station) عبر حسابات IAM.";

/**
 * Returns `true` when automatic first-request demo seeding must be skipped
 * (clean production database safety guard).
 */
export function isAutoSeedDisabled(): boolean {
  return (
    isFlagEnabled(process.env.SINDEAN_DISABLE_AUTO_SEED) ||
    isProductionAuthEnforced()
  );
}

/**
 * Neutralizes `?demo=1` / `?demo=true` query flags whenever production demo guard is active.
 */
export function resolveDemoFlag(
  rawParam: string | string[] | null | undefined,
  allowTrueWord = false
): boolean {
  if (isDemoToolsDisabled() || isProductionAuthEnforced()) return false;
  const val = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  if (!val) return false;
  if (val === "1") return true;
  if (allowTrueWord && val.toLowerCase() === "true") return true;
  return false;
}

/**
 * Deterministic classifier for demo-only reset and simulation action names.
 * Never matches legitimate operational ERP/MES/CPQ mutations.
 */
export function isDemoOnlyActionName(action: unknown): boolean {
  if (typeof action !== "string") return false;
  const normalized = action.trim().toUpperCase();
  if (!normalized) return false;

  if (normalized.startsWith("DEMO_")) return true;
  if (normalized.startsWith("SIMULATE_")) return true;
  // Shop-floor simulation shortcuts (`SIM_START_OPERATION`, `SIM_QC_PASS`, `SIM_RECORD_SCAN`, ...)
  // fabricate production history and must never run against a production database.
  if (normalized.startsWith("SIM_")) return true;
  if (normalized.startsWith("RESET_DEMO")) return true;
  if (normalized.endsWith("_DEMO") && normalized.includes("RESET")) return true;
  if (normalized.includes("RESET") && normalized.includes("DEMO")) return true;
  if (normalized.includes("SIMULATE_") || normalized.includes("_SIMULATION")) {
    return true;
  }
  return false;
}

/**
 * Server-side route guard for `/api/[module]/actions` endpoints.
 * Returns a `403 DEMO_TOOLS_DISABLED` NextResponse when production guard is active and
 * the requested action is a demo simulation or demo reset; otherwise returns `null`.
 */
export function guardDemoActionRequest(action: unknown): NextResponse | null {
  if (!isDemoToolsDisabled() && !isProductionAuthEnforced()) return null;
  if (!isDemoOnlyActionName(action)) return null;

  return NextResponse.json(
    {
      ok: false,
      error: DEMO_TOOLS_DISABLED_MESSAGE_AR,
      code: "DEMO_TOOLS_DISABLED",
    },
    { status: 403 }
  );
}

/**
 * Server-side guard for exclusively demo endpoints (e.g., `/api/auth/demo-login`).
 */
export function guardDemoOnlyEndpoint(): NextResponse | null {
  if (!isDemoToolsDisabled() && !isProductionAuthEnforced()) return null;

  return NextResponse.json(
    {
      ok: false,
      error: DEMO_TOOLS_DISABLED_MESSAGE_AR,
      code: "DEMO_TOOLS_DISABLED",
    },
    { status: 403 }
  );
}
