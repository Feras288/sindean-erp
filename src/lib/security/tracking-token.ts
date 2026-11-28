import crypto from "crypto";

/**
 * Cryptographic Public Tracking Token Utilities (Server-Side Only).
 *
 * Security Invariants (Screen 21 Sections 21, 23, 28, 42):
 * - Live tokens use 192 bits (24 CSPRNG bytes -> 32 URL-safe base64url chars),
 *   exceeding the 128-bit cryptographic minimum.
 * - Independent of orderCode, non-sequential, and practically unguessable.
 * - Only SHA-256 token hashes are persisted in PostgreSQL (`PublicTrackingLink.tokenHash`).
 * - Raw tokens are NEVER logged, NEVER persisted in plaintext for live tokens,
 *   and NEVER placed into WhatsApp inquiry texts or client analytics.
 */

export const MIN_LIVE_TOKEN_ENTROPY_BYTES = 24; // 192 bits (> 128-bit requirement)

export function generateSecureTrackingToken(): string {
  return `snd_${crypto.randomBytes(MIN_LIVE_TOKEN_ENTROPY_BYTES).toString("base64url")}`;
}

export function hashTrackingToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function buildNonSecretTokenPrefix(rawToken: string): string {
  const cleaned = rawToken.trim();
  if (cleaned.length <= 8) return `${cleaned.slice(0, 3)}…`;
  return `${cleaned.slice(0, 8)}…`;
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
