import { NextResponse } from "next/server";
import { z } from "zod";
import { legacyMesDisabledResponse } from "@/lib/auth/legacy-mes-guard";
import {
  MES_SESSION_COOKIE,
  createSignedSessionToken,
  extractSessionFromRequest,
  verifyAdminPin,
} from "@/lib/auth/mes-session";
import { resolveCookieSecureFlag } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import {
  clearThrottle,
  getThrottleStatus,
  registerThrottleFailure,
  type ThrottleKeySpec,
} from "@/lib/security/auth-throttle";
import {
  describeClientIpForAudit,
  resolveTrustedClientIp,
} from "@/lib/security/client-ip";
import { isLegacyMesEnabled } from "@/lib/runtime/demo-guard";

const loginSchema = z.object({
  pin: z.string().trim().min(4).max(32),
  operatorName: z.string().trim().min(2).max(60).optional(),
});

/**
 * P0-6: the shared MES PIN is protected by a GLOBAL exponential-backoff throttle
 * (spoofed headers cannot reset it) plus a per-IP throttle when a trusted proxy
 * supplies the client address.
 */
function mesPinThrottleKeys(request: Request): ThrottleKeySpec[] {
  const keys: ThrottleKeySpec[] = [{ key: "mes-pin:global", freeAttempts: 10 }];
  const ip = resolveTrustedClientIp(request);
  if (ip) keys.push({ key: `mes-pin:ip:${ip}`, freeAttempts: 5 });
  return keys;
}

export async function GET(request: Request) {
  if (!isLegacyMesEnabled()) return legacyMesDisabledResponse();
  const session = extractSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }
  return NextResponse.json(
    {
      authenticated: true,
      operatorName: session.operatorName,
      role: session.role,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  if (!isLegacyMesEnabled()) return legacyMesDisabledResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "MALFORMED_JSON_BODY" },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "INVALID_CREDENTIALS_PAYLOAD" },
      { status: 400 }
    );
  }

  const keys = mesPinThrottleKeys(request);
  const throttle = await getThrottleStatus(keys);
  if (throttle.locked) {
    return NextResponse.json(
      {
        ok: false,
        error: "PIN_LOCKED",
        retryAfterSeconds: throttle.retryAfterSeconds,
      },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
    );
  }

  if (!verifyAdminPin(parsed.data.pin)) {
    const failure = await registerThrottleFailure(keys);
    await prisma.authAuditLog
      .create({
        data: {
          userId: null,
          identifier: "legacy-mes-pin",
          eventType: failure.lockedUntil ? "MES_PIN_LOCKOUT" : "MES_PIN_FAILED",
          ipAddress: describeClientIpForAudit(request),
          userAgent: request.headers.get("user-agent")?.slice(0, 240) ?? null,
        },
      })
      .catch(() => undefined);
    return NextResponse.json(
      { ok: false, error: "INVALID_PIN" },
      { status: 401 }
    );
  }

  await clearThrottle(keys.map((k) => k.key));

  const operatorName = parsed.data.operatorName ?? "م. راشد القحطاني";
  const token = createSignedSessionToken(operatorName);

  const response = NextResponse.json(
    {
      ok: true,
      authenticated: true,
      operatorName,
    },
    { status: 200 }
  );

  response.cookies.set({
    name: MES_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: resolveCookieSecureFlag(request),
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, authenticated: false });
  response.cookies.set({
    name: MES_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
