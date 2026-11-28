import crypto from "node:crypto";
import { isProductionAuthEnforced } from "@/lib/runtime/demo-guard";

export const MES_SESSION_COOKIE = "sindean_mes_operator";

const DEV_MES_SECRET_FALLBACK = "sindean-riyadh-mes-hmac-secret-2026-dev-fallback";
const FORBIDDEN_PROD_SECRETS = new Set([
  DEV_MES_SECRET_FALLBACK,
  "sindean-riyadh-platform-hmac-secret-2026-dev",
  "change-me-in-production-to-64-char-random-hex",
  "changeme",
  "secret",
]);

export interface MesOperatorSession {
  operatorName: string;
  role: "production_lead";
  issuedAt: number;
  expiresAt: number;
}

function getSecret(): string {
  const configured = (
    process.env.MES_SESSION_SECRET ??
    process.env.SINDEAN_SESSION_SECRET ??
    ""
  ).trim();

  if (isProductionAuthEnforced()) {
    if (
      !configured ||
      configured.length < 32 ||
      FORBIDDEN_PROD_SECRETS.has(configured)
    ) {
      throw new Error(
        "PRODUCTION_SECRET_MISCONFIGURED: Set a strong MES_SESSION_SECRET (>= 32 chars) when SINDEAN_ENFORCE_AUTH=true."
      );
    }
    return configured;
  }

  return configured || DEV_MES_SECRET_FALLBACK;
}

export function getConfiguredAdminPin(): string {
  const configured = (process.env.MES_ADMIN_PIN ?? "").trim();
  if (isProductionAuthEnforced()) {
    if (!configured || configured === "2026" || configured.length < 6) {
      throw new Error(
        "PRODUCTION_PIN_MISCONFIGURED: Configure a non-default MES_ADMIN_PIN (>= 6 chars) when SINDEAN_ENFORCE_AUTH=true."
      );
    }
    return configured;
  }
  return configured || "2026";
}

export function verifyAdminPin(inputPin: string): boolean {
  const expected = Buffer.from(getConfiguredAdminPin(), "utf8");
  const actual = Buffer.from(inputPin.trim(), "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function createSignedSessionToken(operatorName: string): string {
  const now = Date.now();
  const payload: MesOperatorSession = {
    operatorName: operatorName.trim().slice(0, 60) || "م. راشد القحطاني",
    role: "production_lead",
    issuedAt: now,
    expiresAt: now + 1000 * 60 * 60 * 12, // 12 hours shift token
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  return `${encoded}.${sig}`;
}

export function verifySignedSessionToken(
  token: string | undefined | null
): MesOperatorSession | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, providedSig] = token.split(".");
  if (!encoded || !providedSig) return null;

  let secret: string;
  try {
    secret = getSecret();
  } catch {
    return null;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as MesOperatorSession;
    if (!parsed.expiresAt || parsed.expiresAt < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractSessionFromRequest(
  request: Request
): MesOperatorSession | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const pairs = cookieHeader.split(";").map((part) => part.trim());
  for (const pair of pairs) {
    if (pair.startsWith(`${MES_SESSION_COOKIE}=`)) {
      const value = pair.slice(MES_SESSION_COOKIE.length + 1);
      return verifySignedSessionToken(decodeURIComponent(value));
    }
  }
  return null;
}
