import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import type { AnySindeanRoleKey, PrismaUserRole } from "@/domain/auth/roles";
import {
  isDemoToolsDisabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";

export const PLATFORM_SESSION_COOKIE = "sindean_session";

const DEV_SESSION_SECRET_FALLBACK = "sindean-riyadh-platform-hmac-secret-2026-dev";
const FORBIDDEN_PROD_SECRETS = new Set([
  DEV_SESSION_SECRET_FALLBACK,
  "sindean-riyadh-mes-hmac-secret-2026-dev-fallback",
  "change-me-in-production-to-64-char-random-hex",
  "changeme",
  "secret",
]);

export interface PlatformSessionPayload {
  userId: string;
  iamUserId?: string | null;
  sessionId?: string | null;
  email: string;
  fullName: string;
  organization: string | null;
  role: AnySindeanRoleKey;
  prismaRole: PrismaUserRole;
  isDemoSession: boolean;
  salesScopeId?: string | null;
  driverId?: string | null;
  assignedStationCode?: string | null;
  linkedDistributorId?: string | null;
  linkedCustomerId?: string | null;
  mustChangePassword?: boolean;
  issuedAt: number;
  expiresAt: number;
}

export function getSessionSecret(): string {
  const configured = (
    process.env.SINDEAN_SESSION_SECRET ??
    process.env.MES_SESSION_SECRET ??
    ""
  ).trim();

  const strictProd = isProductionAuthEnforced();
  if (strictProd) {
    if (
      !configured ||
      configured.length < 32 ||
      FORBIDDEN_PROD_SECRETS.has(configured)
    ) {
      throw new Error(
        "PRODUCTION_SECRET_MISCONFIGURED: Set a cryptographically random SINDEAN_SESSION_SECRET (or MES_SESSION_SECRET) of at least 32 characters when SINDEAN_ENFORCE_AUTH=true."
      );
    }
    return configured;
  }

  return configured || DEV_SESSION_SECRET_FALLBACK;
}

export function resolveCookieSecureFlag(request?: Request): boolean {
  const explicit = (process.env.SINDEAN_COOKIE_SECURE ?? "").trim().toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;

  if (request) {
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto === "https") return true;
    if (request.url.startsWith("https://")) return true;

    try {
      const host = new URL(request.url).hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
        return false;
      }
    } catch {
      // Fall through to env detection
    }
  }

  if (process.env.HTTPS === "true") return true;
  return isProductionAuthEnforced() || isDemoToolsDisabled();
}

export function signPlatformSession(
  input: Omit<PlatformSessionPayload, "issuedAt" | "expiresAt">,
  remember = false
): string {
  const now = Date.now();
  const ttlMs = remember ? 1000 * 60 * 60 * 24 * 14 : 1000 * 60 * 60 * 12;
  const payload: PlatformSessionPayload = {
    ...input,
    issuedAt: now,
    expiresAt: now + ttlMs,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  return `${encoded}.${sig}`;
}

export function verifyPlatformSession(
  token: string | undefined | null
): PlatformSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;

  let secret: string;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as PlatformSessionPayload;
    if (!parsed.expiresAt || parsed.expiresAt < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getPlatformSessionFromRequest(
  request: Request
): PlatformSessionPayload | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${PLATFORM_SESSION_COOKIE}=`)) {
      const value = trimmed.slice(PLATFORM_SESSION_COOKIE.length + 1);
      return verifyPlatformSession(decodeURIComponent(value));
    }
  }
  return null;
}

export function attachPlatformSessionCookie(
  response: NextResponse,
  token: string,
  remember = false,
  request?: Request
): void {
  response.cookies.set({
    name: PLATFORM_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: resolveCookieSecureFlag(request),
    path: "/",
    maxAge: remember ? 60 * 60 * 24 * 14 : 60 * 60 * 12,
  });
}

export function clearPlatformSessionCookie(
  response: NextResponse,
  request?: Request
): void {
  response.cookies.set({
    name: PLATFORM_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: resolveCookieSecureFlag(request),
    path: "/",
    maxAge: 0,
  });
}
