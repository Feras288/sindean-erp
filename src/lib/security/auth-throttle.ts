import { prisma } from "@/lib/db/prisma";

/**
 * PostgreSQL-backed exponential-backoff throttle for credential checks (P0-6).
 *
 * Every protected key (account identifier, trusted client IP, MES PIN console) gets a
 * number of free failures; after that each additional failure doubles the lockout
 * (30s, 60s, 2m, 4m ... capped at 15 minutes). Failures are NOT forgotten when a lock
 * expires — only a successful authentication or 24h of inactivity resets the counter —
 * so header spoofing or simply waiting out a short lock can no longer yield unlimited
 * guesses.
 */

export interface ThrottleKeySpec {
  key: string;
  freeAttempts: number;
}

export const THROTTLE_BASE_LOCK_MS = 30_000;
export const THROTTLE_MAX_LOCK_MS = 15 * 60_000;
export const THROTTLE_DECAY_MS = 24 * 60 * 60_000;

export function computeLockDurationMs(failures: number, freeAttempts: number): number {
  if (failures < freeAttempts) return 0;
  const exponent = Math.min(20, failures - freeAttempts);
  return Math.min(THROTTLE_MAX_LOCK_MS, THROTTLE_BASE_LOCK_MS * 2 ** exponent);
}

export interface ThrottleStatus {
  locked: boolean;
  lockedUntil: Date | null;
  retryAfterSeconds: number;
}

export async function getThrottleStatus(
  keys: ThrottleKeySpec[],
  now: Date = new Date()
): Promise<ThrottleStatus> {
  if (keys.length === 0) {
    return { locked: false, lockedUntil: null, retryAfterSeconds: 0 };
  }
  const rows = await prisma.loginThrottle.findMany({
    where: { key: { in: keys.map((k) => k.key) } },
  });
  let lockedUntil: Date | null = null;
  for (const row of rows) {
    if (row.lockedUntil && row.lockedUntil.getTime() > now.getTime()) {
      if (!lockedUntil || row.lockedUntil.getTime() > lockedUntil.getTime()) {
        lockedUntil = row.lockedUntil;
      }
    }
  }
  return {
    locked: Boolean(lockedUntil),
    lockedUntil,
    retryAfterSeconds: lockedUntil
      ? Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000))
      : 0,
  };
}

export interface ThrottleFailureResult {
  lockedUntil: Date | null;
  /** Failures recorded on the first (primary) key. */
  primaryFailures: number;
  /** Remaining free attempts on the primary key before a lock starts. */
  attemptsRemaining: number;
}

export async function registerThrottleFailure(
  keys: ThrottleKeySpec[],
  now: Date = new Date()
): Promise<ThrottleFailureResult> {
  let lockedUntil: Date | null = null;
  let primaryFailures = 0;
  let attemptsRemaining = 0;

  for (let i = 0; i < keys.length; i += 1) {
    const spec = keys[i]!;
    const existing = await prisma.loginThrottle.findUnique({ where: { key: spec.key } });
    const stale =
      existing && now.getTime() - existing.updatedAt.getTime() > THROTTLE_DECAY_MS;

    // Atomic increment so concurrent failures are all counted.
    const row = existing && !stale
      ? await prisma.loginThrottle.update({
          where: { key: spec.key },
          data: { failedAttempts: { increment: 1 } },
        })
      : await prisma.loginThrottle.upsert({
          where: { key: spec.key },
          create: { key: spec.key, failedAttempts: 1, lockedUntil: null },
          update: { failedAttempts: 1, lockedUntil: null },
        });

    const lockMs = computeLockDurationMs(row.failedAttempts, spec.freeAttempts);
    if (lockMs > 0) {
      const until = new Date(now.getTime() + lockMs);
      await prisma.loginThrottle.update({
        where: { key: spec.key },
        data: { lockedUntil: until },
      });
      if (!lockedUntil || until.getTime() > lockedUntil.getTime()) lockedUntil = until;
    }

    if (i === 0) {
      primaryFailures = row.failedAttempts;
      attemptsRemaining = Math.max(0, spec.freeAttempts - row.failedAttempts);
    }
  }

  return { lockedUntil, primaryFailures, attemptsRemaining };
}

export async function clearThrottle(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await prisma.loginThrottle.deleteMany({ where: { key: { in: keys } } });
}

export function loginThrottleKeys(
  normalizedIdentifier: string,
  trustedIp: string | null
): ThrottleKeySpec[] {
  const keys: ThrottleKeySpec[] = [
    { key: `login:id:${normalizedIdentifier}`, freeAttempts: 5 },
  ];
  if (trustedIp) keys.push({ key: `login:ip:${trustedIp}`, freeAttempts: 30 });
  return keys;
}
