import { NextResponse, type NextRequest } from "next/server";
import {
  EDGE_SESSION_COOKIE,
  isEdgeAuthEnforced,
  verifyEdgePlatformSession,
} from "@/lib/auth/edge-session";

/**
 * SINDEAN Edge Authentication & Role Boundary Middleware.
 *
 * - Public Storefront, Catalog, Login, Public Tracking (`/track`), and Public APIs are always open.
 * - When `SINDEAN_ENFORCE_AUTH=true`:
 *   1. All internal ERP / MES / CPQ pages redirect unauthenticated users to `/login?next=...`.
 *   2. All internal `/api/*` endpoints return `401 UNAUTHORIZED` without a valid HMAC-signed session.
 *   3. External accounts (`distributor`, `customer`) are strictly isolated to `/portal`, `/configurator`,
 *      `/order-review`, and storefront/tracking routes; internal factory pages redirect to `/portal`
 *      and internal-only APIs return `403 FORBIDDEN_EXTERNAL_ROLE`.
 *   4. Shop-floor `station_worker` accounts are restricted from administrative/financial pages.
 * - Even outside strict enforcement mode, a real (non-demo) external session is blocked from calling
 *   internal-only factory admin APIs directly.
 */

const PUBLIC_PAGE_EXACT = new Set([
  "/",
  "/catalog",
  "/login",
  "/track",
  "/tracking",
  "/admin/mes",
]);

const PUBLIC_PAGE_PREFIXES = ["/products/"];

const PUBLIC_API_EXACT = new Set([
  "/api/health",
  "/api/health/ready",
  "/api/catalog",
  "/api/pricing/quote",
  "/api/rfq",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/me",
  "/api/auth/demo-login",
  "/api/public-tracking",
  "/api/track",
  "/api/inventory/films",
  "/api/catalog-studio/published",
  "/api/rules-studio/published",
]);

const PUBLIC_API_PREFIXES = [
  "/api/products/",
  "/api/admin/mes/",
];

const EXTERNAL_ALLOWED_PAGES = [
  "/account",
  "/portal",
  "/configurator",
  "/order-review",
  "/track",
  "/tracking",
  "/catalog",
  "/products/",
  "/login",
];

const EXTERNAL_ALLOWED_API_PREFIXES = [
  "/api/portal",
  "/api/configurator",
  "/api/order-review",
  "/api/public-tracking",
  "/api/track",
  "/api/auth/",
  "/api/catalog",
  "/api/pricing/",
  "/api/rfq",
  "/api/inventory/films",
  "/api/catalog-studio/published",
  "/api/rules-studio/published",
  "/api/notifications/summary",
];

const STATION_WORKER_RESTRICTED_PAGES = [
  "/dashboard",
  "/users",
  "/payments",
  "/settings",
  "/audit",
  "/reports",
  "/rules",
  "/catalog-studio",
  "/approval",
  "/revisions",
  "/inventory",
  "/delivery",
];

function isPublicPage(pathname: string): boolean {
  if (PUBLIC_PAGE_EXACT.has(pathname)) return true;
  return PUBLIC_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isPublicApi(pathname: string): boolean {
  if (PUBLIC_API_EXACT.has(pathname)) return true;
  return PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isAllowedForExternalPage(pathname: string): boolean {
  if (pathname === "/") return true;
  return EXTERNAL_ALLOWED_PAGES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`) || (p.endsWith("/") && pathname.startsWith(p))
  );
}

function isAllowedForExternalApi(pathname: string): boolean {
  return EXTERNAL_ALLOWED_API_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`) || (p.endsWith("/") && pathname.startsWith(p))
  );
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // Skip public routes immediately
  if (isApi ? isPublicApi(pathname) : isPublicPage(pathname)) {
    return NextResponse.next();
  }

  const enforced = isEdgeAuthEnforced();
  const rawToken = request.cookies.get(EDGE_SESSION_COOKIE)?.value;
  const session = await verifyEdgePlatformSession(rawToken);

  // Strict Production Enforcement Mode
  if (enforced) {
    if (!session || session.isDemoSession) {
      if (isApi) {
        return NextResponse.json(
          {
            ok: false,
            error: "يرجى تسجيل الدخول للوصول إلى هذا المورد.",
            code: "UNAUTHORIZED",
          },
          { status: 401 }
        );
      }
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }

    const isExternal =
      session.role === "distributor" || session.role === "customer";

    if (isExternal) {
      if (isApi && !isAllowedForExternalApi(pathname)) {
        return NextResponse.json(
          {
            ok: false,
            error: "هذا المورد مخصص لموظفي مصنع سنديان فقط وغير متاح للحسابات الخارجية.",
            code: "FORBIDDEN_EXTERNAL_ROLE",
          },
          { status: 403 }
        );
      }
      if (!isApi && !isAllowedForExternalPage(pathname)) {
        return NextResponse.redirect(new URL("/portal", request.url));
      }
    }

    if (
      session.role === "station_worker" &&
      !isApi &&
      STATION_WORKER_RESTRICTED_PAGES.some(
        (p) => pathname === p || pathname.startsWith(`${p}/`)
      )
    ) {
      return NextResponse.redirect(new URL("/station", request.url));
    }

    return NextResponse.next();
  }

  // Non-enforced dev/preview mode: still enforce external isolation for real non-demo sessions
  if (
    session &&
    !session.isDemoSession &&
    (session.role === "distributor" || session.role === "customer") &&
    isApi &&
    !isAllowedForExternalApi(pathname)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "هذا المورد مخصص لموظفي مصنع سنديان فقط وغير متاح للحسابات الخارجية.",
        code: "FORBIDDEN_EXTERNAL_ROLE",
      },
      { status: 403 }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|images/|robots.txt|sitemap.xml).*)",
  ],
};
