/**
 * Trusted client IP resolution (P0-6).
 *
 * `X-Forwarded-For` / `X-Real-IP` are attacker-controlled unless the request passed
 * through a reverse proxy WE operate. They are therefore ignored for security
 * decisions unless explicitly trusted via configuration:
 *
 * - `SINDEAN_TRUSTED_PROXY_HOPS=<n>` (n >= 1): number of trusted reverse proxies in front
 *   of Next.js. The client address is the n-th entry from the RIGHT of `X-Forwarded-For`
 *   (entries further left were supplied by the client and are never trusted).
 * - `SINDEAN_TRUST_X_REAL_IP=true`: trust a single `X-Real-IP` set by our own proxy.
 *
 * When neither is configured, no client IP is known and per-IP throttling is skipped;
 * per-account throttling (which cannot be bypassed by header spoofing) always applies.
 */

const IP_PATTERN = /^[0-9a-fA-F:.]{2,45}$/;

function sanitizeIp(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  return IP_PATTERN.test(value) ? value : null;
}

export function getTrustedProxyHops(): number {
  const parsed = Number.parseInt(process.env.SINDEAN_TRUSTED_PROXY_HOPS ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 10) : 0;
}

/** Returns the verified client IP, or `null` when it cannot be established safely. */
export function resolveTrustedClientIp(request: Request): string | null {
  const hops = getTrustedProxyHops();
  if (hops > 0) {
    const chain = (request.headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (chain.length >= hops) {
      return sanitizeIp(chain[chain.length - hops]);
    }
    return null;
  }

  const trustRealIp = ["1", "true", "yes", "on"].includes(
    (process.env.SINDEAN_TRUST_X_REAL_IP ?? "").trim().toLowerCase()
  );
  if (trustRealIp) {
    return sanitizeIp(request.headers.get("x-real-ip"));
  }
  return null;
}

/**
 * Audit-friendly label: the verified IP when available, otherwise the client-claimed
 * value explicitly marked as unverified (never used for any security decision).
 */
export function describeClientIpForAudit(request: Request): string {
  const trusted = resolveTrustedClientIp(request);
  if (trusted) return trusted;
  const claimed = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")[0]
    ?.trim()
    .slice(0, 45);
  return claimed ? `unverified:${claimed}` : "unknown";
}
