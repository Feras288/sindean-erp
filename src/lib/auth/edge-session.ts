import type { AnySindeanRoleKey } from "@/domain/auth/roles";

export const EDGE_SESSION_COOKIE = "sindean_session";

const DEV_SESSION_SECRET_FALLBACK = "sindean-riyadh-platform-hmac-secret-2026-dev";
const FORBIDDEN_PROD_SECRETS = new Set([
  DEV_SESSION_SECRET_FALLBACK,
  "sindean-riyadh-mes-hmac-secret-2026-dev-fallback",
  "change-me-in-production-to-64-char-random-hex",
  "changeme",
  "secret",
]);

const TRUTHY_FLAGS = new Set(["1", "true", "yes", "on"]);

export interface EdgeSessionClaims {
  userId: string;
  iamUserId?: string | null;
  sessionId?: string | null;
  email: string;
  fullName: string;
  role: AnySindeanRoleKey;
  isDemoSession: boolean;
  expiresAt: number;
}

export function isEdgeAuthEnforced(): boolean {
  const s = (process.env.SINDEAN_ENFORCE_AUTH ?? "").trim().toLowerCase();
  const p = (process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH ?? "").trim().toLowerCase();
  if (TRUTHY_FLAGS.has(s) || TRUTHY_FLAGS.has(p)) {
    return true;
  }
  const allowDemo =
    TRUTHY_FLAGS.has((process.env.SINDEAN_ALLOW_DEMO_MODE ?? "").trim().toLowerCase()) ||
    TRUTHY_FLAGS.has((process.env.NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE ?? "").trim().toLowerCase());
  if (process.env.NODE_ENV === "production" && !allowDemo) {
    return true;
  }
  return false;
}

function getEdgeSessionSecret(): string | null {
  const configured = (
    process.env.SINDEAN_SESSION_SECRET ??
    process.env.MES_SESSION_SECRET ??
    ""
  ).trim();

  if (isEdgeAuthEnforced()) {
    if (
      !configured ||
      configured.length < 32 ||
      FORBIDDEN_PROD_SECRETS.has(configured)
    ) {
      return null;
    }
    return configured;
  }

  return configured || DEV_SESSION_SECRET_FALLBACK;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(base64Url.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Edge-runtime compatible HMAC-SHA256 verification for `sindean_session`.
 */
export async function verifyEdgePlatformSession(
  token: string | undefined | null
): Promise<EdgeSessionClaims | null> {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const secret = getEdgeSessionSecret();
  if (!secret) return null;

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(encoded));
    const expectedSig = uint8ArrayToBase64Url(new Uint8Array(mac));
    if (!constantTimeEquals(sig, expectedSig)) return null;

    const jsonBytes = base64UrlToUint8Array(encoded);
    const parsed = JSON.parse(
      new TextDecoder().decode(jsonBytes)
    ) as EdgeSessionClaims;

    if (!parsed || typeof parsed.expiresAt !== "number" || parsed.expiresAt < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
