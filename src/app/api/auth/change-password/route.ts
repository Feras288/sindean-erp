import { NextResponse } from "next/server";
import { z } from "zod";
import { prismaRoleFromIamRole, type AnySindeanRoleKey } from "@/domain/auth/roles";
import { validateNewPassword } from "@/domain/auth/password-policy";
import { verifyLivePlatformSession } from "@/lib/auth/api-guard";
import {
  hashPasswordAsync,
  verifyPasswordAsync,
} from "@/lib/auth/password";
import {
  attachPlatformSessionCookie,
  getPlatformSessionFromRequest,
  signPlatformSession,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import {
  clearThrottle,
  getThrottleStatus,
  registerThrottleFailure,
} from "@/lib/security/auth-throttle";
import { describeClientIpForAudit } from "@/lib/security/client-ip";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  currentPassword: z.string().min(1, "يرجى إدخال كلمة المرور الحالية").max(128),
  newPassword: z.string().min(1, "يرجى إدخال كلمة المرور الجديدة").max(128),
});

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * P0-2: Self-service password change for every authenticated SINDEAN account.
 *
 * - Requires a live, non-revoked, non-demo session + the CURRENT password (or the
 *   one-time temporary credential issued by Screen 18).
 * - Enforces the SINDEAN password policy (rejects the published `Demo@1234`).
 * - Clears `mustChangePassword` / temporary credential, revokes every OTHER live
 *   session of the account and re-issues the current session cookie.
 * - Throttled per account with exponential backoff.
 */
export async function POST(request: Request) {
  const session = await verifyLivePlatformSession(request);
  if (!session || session.isDemoSession) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED", message: "يرجى تسجيل الدخول أولاً." },
      { status: 401, headers: NO_STORE }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "MALFORMED_JSON_BODY" },
      { status: 400, headers: NO_STORE }
    );
  }
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "VALIDATION_FAILED",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400, headers: NO_STORE }
    );
  }

  const throttleKeys = [
    { key: `pwchange:user:${session.iamUserId ?? session.userId}`, freeAttempts: 5 },
  ];
  const throttle = await getThrottleStatus(throttleKeys);
  if (throttle.locked) {
    return NextResponse.json(
      {
        ok: false,
        error: "TOO_MANY_ATTEMPTS",
        message: "تم إيقاف محاولات تغيير كلمة المرور مؤقتاً بسبب تكرار الأخطاء.",
        retryAfterSeconds: throttle.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { ...NO_STORE, "Retry-After": String(throttle.retryAfterSeconds) },
      }
    );
  }

  const [iamUser, userById] = await Promise.all([
    session.iamUserId
      ? prisma.iamUser.findUnique({ where: { userId: session.iamUserId } })
      : Promise.resolve(null),
    prisma.user.findUnique({ where: { id: session.userId } }),
  ]);
  const legacyUser =
    userById ??
    (iamUser
      ? await prisma.user.findFirst({
          where: {
            OR: [
              { phone: iamUser.normalizedMobile },
              ...(iamUser.email ? [{ email: iamUser.email.toLowerCase() }] : []),
            ],
          },
        })
      : null);

  if (!iamUser && !legacyUser) {
    return NextResponse.json(
      { ok: false, error: "ACCOUNT_NOT_FOUND" },
      { status: 404, headers: NO_STORE }
    );
  }

  const { currentPassword, newPassword } = parsed.data;
  let currentValid = false;
  if (iamUser?.tempPasswordHash) {
    currentValid = await verifyPasswordAsync(currentPassword, iamUser.tempPasswordHash);
  }
  if (!currentValid && legacyUser) {
    currentValid = await verifyPasswordAsync(currentPassword, legacyUser.passwordHash);
  }

  const ipAddress = describeClientIpForAudit(request);
  if (!currentValid) {
    await registerThrottleFailure(throttleKeys);
    await prisma.authAuditLog.create({
      data: {
        userId: legacyUser?.id ?? null,
        identifier: session.email,
        eventType: "PASSWORD_CHANGE_FAILED",
        ipAddress,
        userAgent: request.headers.get("user-agent")?.slice(0, 240) ?? null,
      },
    });
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_CURRENT_PASSWORD",
        message: "كلمة المرور الحالية غير صحيحة.",
      },
      { status: 400, headers: NO_STORE }
    );
  }

  if (newPassword === currentPassword) {
    return NextResponse.json(
      {
        ok: false,
        error: "PASSWORD_POLICY_FAILED",
        errorsAr: ["يجب أن تختلف كلمة المرور الجديدة عن الحالية."],
      },
      { status: 400, headers: NO_STORE }
    );
  }

  const policy = validateNewPassword(newPassword, {
    personalTokens: [
      session.email,
      iamUser?.email,
      legacyUser?.email,
      iamUser?.normalizedMobile?.slice(-9),
      legacyUser?.phone?.slice(-9),
    ],
  });
  if (!policy.ok) {
    return NextResponse.json(
      { ok: false, error: "PASSWORD_POLICY_FAILED", errorsAr: policy.errorsAr },
      { status: 400, headers: NO_STORE }
    );
  }

  const newHash = await hashPasswordAsync(newPassword);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    if (legacyUser) {
      await tx.user.update({
        where: { id: legacyUser.id },
        data: { passwordHash: newHash, failedLoginAttempts: 0, lockedUntil: null },
      });
    } else if (iamUser) {
      // IAM-only account: materialize the unified login identity so the new password persists.
      await tx.user.create({
        data: {
          email: (iamUser.email ?? `${iamUser.userId.toLowerCase()}@accounts.sindean.sa`).toLowerCase(),
          phone: iamUser.normalizedMobile,
          fullName: iamUser.fullName,
          role: prismaRoleFromIamRole(iamUser.roleId as AnySindeanRoleKey),
          passwordHash: newHash,
          isActive: iamUser.status !== "disabled",
        },
      });
    }

    if (iamUser) {
      await tx.iamUser.update({
        where: { id: iamUser.id },
        data: {
          mustChangePassword: false,
          tempPasswordHash: null,
          ...(iamUser.status === "pending_activation"
            ? { status: "active", activatedAt: now }
            : {}),
        },
      });
      await tx.iamUserSession.updateMany({
        where: {
          userId: iamUser.userId,
          status: "active",
          ...(session.sessionId ? { sessionId: { not: session.sessionId } } : {}),
        },
        data: {
          status: "revoked",
          revokedAt: now,
          revokedBy: session.fullName,
          revocationReasonAr: "إبطال تلقائي بعد تغيير كلمة المرور",
        },
      });
    }

    await tx.authAuditLog.create({
      data: {
        userId: legacyUser?.id ?? null,
        identifier: session.email,
        eventType: "PASSWORD_CHANGED",
        ipAddress,
        userAgent: request.headers.get("user-agent")?.slice(0, 240) ?? null,
      },
    });
  });

  await clearThrottle(throttleKeys.map((k) => k.key));

  // Re-issue the current session cookie without the pending-change flag.
  const base = getPlatformSessionFromRequest(request) ?? session;
  const remember = base.expiresAt - base.issuedAt > 1000 * 60 * 60 * 13;
  const { issuedAt: _issuedAt, expiresAt: _expiresAt, ...claims } = base;
  void _issuedAt;
  void _expiresAt;
  const token = signPlatformSession(
    { ...claims, role: session.role, mustChangePassword: false },
    remember
  );

  const response = NextResponse.json(
    {
      ok: true,
      message: "تم تغيير كلمة المرور بنجاح وإنهاء جميع الجلسات الأخرى لحسابك.",
    },
    { status: 200, headers: NO_STORE }
  );
  attachPlatformSessionCookie(response, token, remember, request);
  return response;
}
