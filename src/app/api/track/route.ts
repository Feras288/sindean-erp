import { NextResponse } from "next/server";
import {
  listTrackingSamples,
  lookupMesTracking,
} from "@/lib/db/mes-repository";
import { resolvePublicTrackingByToken } from "@/lib/db/public-tracking-service";
import {
  isProductionAuthEnforced,
  resolveDemoFlag,
} from "@/lib/runtime/demo-guard";

const PUBLIC_SECURITY_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * Unified `/api/track` endpoint:
 * - Screen 21 Secure Public Token Tracking when `?t=<token>` is supplied (ignores `orderId`/`code`!).
 * - Preserves legacy MES QR lookup (`?code=...` / `?samples=1`) for backward compatibility with `/admin/mes`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const publicToken = url.searchParams.get("t");
  const code = url.searchParams.get("code")?.trim();
  const samplesOnly = url.searchParams.get("samples") === "1";

  // Screen 21 Public Token Mode (takes absolute precedence whenever `t` is present)
  if (publicToken !== null) {
    try {
      const includeDemoCatalog = resolveDemoFlag(url.searchParams.get("demo"));
      const result = await resolvePublicTrackingByToken({
        rawToken: publicToken,
        clientKey: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "ip:local",
        includeDemoCatalog,
      });
      const status =
        result.state === "VALID" || result.state === "MISSING_TOKEN"
          ? 200
          : result.state === "RATE_LIMITED"
            ? 429
            : result.state === "EXPIRED_TOKEN"
              ? 410
              : 404;
      return NextResponse.json(result, {
        status,
        headers: PUBLIC_SECURITY_HEADERS,
      });
    } catch {
      console.error("[GET /api/track] Public tracking token resolution error");
      return NextResponse.json(
        { ok: false, error: "PUBLIC_TRACKING_SERVICE_ERROR", tracking: null },
        { status: 500, headers: PUBLIC_SECURITY_HEADERS }
      );
    }
  }

  // Legacy MES QR lookup mode (`?code=...` or `?samples=1`) — disabled without token in strict production auth mode
  if (isProductionAuthEnforced()) {
    return NextResponse.json(
      {
        ok: false,
        error: "TOKEN_REQUIRED",
        message: "يرجى استخدام رابط التتبع الآمن المشفّر (?t=...) لمتابعة الطلب.",
      },
      { status: 400, headers: PUBLIC_SECURITY_HEADERS }
    );
  }

  try {
    if (samplesOnly || !code) {
      const samples = await listTrackingSamples();
      return NextResponse.json(
        {
          ok: true,
          samples,
        },
        { status: 200 }
      );
    }

    const origin = `${url.protocol}//${url.host}`;
    const result = await lookupMesTracking(code, origin);

    if (!result) {
      return NextResponse.json(
        {
          ok: false,
          error: "TRACKING_CODE_NOT_FOUND",
          message: `No SINDEAN order, batch, or MES QR serial matched '${code}'.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        tracking: result,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("MES tracking lookup error:", err);
    return NextResponse.json(
      { ok: false, error: "TRACKING_SERVICE_ERROR" },
      { status: 500 }
    );
  }
}
