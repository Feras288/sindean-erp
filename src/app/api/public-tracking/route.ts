import { NextResponse } from "next/server";
import { resolvePublicTrackingByToken } from "@/lib/db/public-tracking-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

/**
 * GET /api/public-tracking?t=<secure-token>&demo=0|1
 *
 * Security & Privacy Guarantees (Screen 21 Sections 21–28, 42):
 * - Validates ONLY the `t` query token via SHA-256 hash lookup in PostgreSQL.
 * - Explicitly IGNORES `orderId` and `code` parameters (cannot bypass token auth or switch orders!).
 * - Never returns financial data, customer PII, internal staff info, or other orders.
 * - Never logs the raw token value in console or error messages.
 * - Sets strict `Cache-Control: no-store, private`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex`.
 */

const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

function deriveClientRateLimitKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return `ip:${firstIp}`;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return `ip:${realIp}`;
  const customTestKey = request.headers.get("x-tracking-client-key")?.trim();
  if (customTestKey) return `key:${customTestKey}`;
  return "ip:local";
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    // Strictly read ONLY `t` (and optional demo flag); deliberately ignore `orderId` / `code`!
    const rawToken = url.searchParams.get("t");
    const includeDemoCatalog = resolveDemoFlag(url.searchParams.get("demo"));

    const result = await resolvePublicTrackingByToken({
      rawToken,
      clientKey: deriveClientRateLimitKey(request),
      includeDemoCatalog,
    });

    const httpStatus =
      result.state === "VALID"
        ? 200
        : result.state === "MISSING_TOKEN"
          ? 200
          : result.state === "RATE_LIMITED"
            ? 429
            : result.state === "EXPIRED_TOKEN"
              ? 410
              : 404;

    return NextResponse.json(result, {
      status: httpStatus,
      headers: SECURITY_HEADERS,
    });
  } catch {
    // Deliberately never log raw URL or token string!
    console.error("[GET /api/public-tracking] Public tracking lookup failed");
    return NextResponse.json(
      {
        ok: false,
        state: "INVALID_TOKEN",
        errorTitleAr: "تعذر تحديث حالة الطلب حالياً",
        errorMessageAr: "تعذر تحديث حالة الطلب حالياً. يرجى المحاولة لاحقاً.",
        tracking: null,
      },
      { status: 500, headers: SECURITY_HEADERS }
    );
  }
}
