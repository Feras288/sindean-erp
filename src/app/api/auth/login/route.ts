import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  prismaRoleFromIamRole,
  resolveRoleDefinition,
  roleKeyFromPrisma,
  type AnySindeanRoleKey,
  type PrismaUserRole,
} from "@/domain/auth/roles";
import {
  normalizeLoginIdentifier,
  runDummyPasswordCheckAsync,
  verifyPasswordAsync,
} from "@/lib/auth/password";
import {
  attachPlatformSessionCookie,
  signPlatformSession,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import {
  clearThrottle,
  getThrottleStatus,
  loginThrottleKeys,
  registerThrottleFailure,
} from "@/lib/security/auth-throttle";
import {
  describeClientIpForAudit,
  resolveTrustedClientIp,
} from "@/lib/security/client-ip";

const loginPayloadSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "يرجى إدخال رقم الجوال أو البريد الإلكتروني")
    .max(160),
  password: z.string().min(1, "يرجى إدخال كلمة المرور").max(128),
  remember: z.boolean().optional().default(false),
});

function summarizeDevice(userAgent: string | null): string {
  if (!userAgent) return "متصفح ويب — دخول موثّق";
  if (/mobile|android|iphone|ipad/i.test(userAgent)) {
    return "جهاز محمول / لوحي — متصفح ويب";
  }
  if (/edg\//i.test(userAgent)) return "حاسب مكتبي — Microsoft Edge";
  if (/chrome\//i.test(userAgent)) return "حاسب مكتبي — Google Chrome";
  if (/safari\//i.test(userAgent)) return "حاسب مكتبي — Safari";
  if (/firefox\//i.test(userAgent)) return "حاسب مكتبي — Firefox";
  return "متصفح ويب — جلسة موثّقة";
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginPayloadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "VALIDATION_FAILED",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const normalized = normalizeLoginIdentifier(parsed.data.identifier);
    if (!normalized) {
      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_IDENTIFIER_FORMAT",
          message:
            "يرجى إدخال بريد إلكتروني صحيح أو رقم جوال سعودي بصيغة 05XXXXXXXX أو +9665XXXXXXXX.",
        },
        { status: 400 }
      );
    }

    // P0-6: security decisions use ONLY a proxy-verified client IP; spoofed X-Forwarded-For
    // values are recorded for forensics but can never reset or dilute the per-account throttle.
    const trustedIp = resolveTrustedClientIp(request);
    const ipAddress = describeClientIpForAudit(request);
    const userAgent = request.headers.get("user-agent")?.slice(0, 240) ?? null;
    const throttleKeys = loginThrottleKeys(normalized.normalized, trustedIp);
    const now = new Date();

    // 1. Check server-enforced PostgreSQL lockout (per account + per trusted IP) BEFORE hashing
    const throttle = await getThrottleStatus(throttleKeys, now);
    if (throttle.locked && throttle.lockedUntil) {
      return NextResponse.json(
        {
          ok: false,
          error: "ACCOUNT_LOCKED",
          message:
            "تم قفل محاولات الدخول مؤقتاً بسبب تكرار المحاولات غير الصحيحة.",
          lockedUntil: throttle.lockedUntil.toISOString(),
          retryAfterSeconds: throttle.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(throttle.retryAfterSeconds) },
        }
      );
    }

    // 2. Unified Identity Lookup across BOTH `User` and Screen 18 `IamUser`
    const [user, iamUserDirect] = await Promise.all([
      prisma.user.findUnique({
        where:
          normalized.type === "email"
            ? { email: normalized.normalized }
            : { phone: normalized.normalized },
      }),
      normalized.type === "phone"
        ? prisma.iamUser.findUnique({
            where: { normalizedMobile: normalized.normalized },
          })
        : prisma.iamUser.findFirst({
            where: {
              email: { equals: normalized.normalized, mode: "insensitive" },
            },
          }),
    ]);

    // Cross-resolve matching IamUser if login was by email/phone present on User
    let iamUser = iamUserDirect;
    if (!iamUser && user) {
      const legacyEmailToIamUserId: Record<string, string> = {
        "alrayyan@sindean.sa": "USR-CUST-001",
        "modern.doors@sindean.sa": "USR-DIST-001",
        "station@sindean.sa": "USR-SW-001",
      };
      const mappedIamId = legacyEmailToIamUserId[user.email.toLowerCase()];
      iamUser =
        (await prisma.iamUser.findUnique({
          where: { normalizedMobile: user.phone },
        })) ??
        (mappedIamId
          ? await prisma.iamUser.findUnique({ where: { userId: mappedIamId } })
          : null);
    }

    // Hard account status guard: if EITHER IamUser is disabled OR User is inactive, deny!
    const accountDisabled =
      iamUser?.status === "disabled" || (user !== null && !user.isActive);
    const hasAccount = Boolean(user || iamUser);

    let passwordValid = false;
    let authenticatedViaIamTemp = false;

    if (hasAccount && !accountDisabled) {
      if (iamUser?.tempPasswordHash) {
        if (await verifyPasswordAsync(parsed.data.password, iamUser.tempPasswordHash)) {
          passwordValid = true;
          authenticatedViaIamTemp = true;
        }
      }
      if (!passwordValid && user) {
        passwordValid = await verifyPasswordAsync(parsed.data.password, user.passwordHash);
      }
      if (!passwordValid && !user && !iamUser?.tempPasswordHash) {
        await runDummyPasswordCheckAsync();
      }
    } else {
      // Constant-time guard to avoid leaking account existence or disabled status
      await runDummyPasswordCheckAsync();
    }

    if (!hasAccount || accountDisabled || !passwordValid) {
      const failure = await registerThrottleFailure(throttleKeys, now);
      const lockedUntil = failure.lockedUntil;

      await prisma.authAuditLog.create({
        data: {
          userId: user?.id ?? null,
          identifier: normalized.normalized,
          eventType: lockedUntil
            ? "LOCKOUT_TRIGGERED"
            : accountDisabled
              ? "LOGIN_DENIED_DISABLED"
              : "LOGIN_FAILED",
          ipAddress,
          userAgent,
        },
      });

      if (lockedUntil) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000)
        );
        return NextResponse.json(
          {
            ok: false,
            error: "ACCOUNT_LOCKED",
            message: `تم تجاوز الحد المسموح من المحاولات الفاشلة. تم قفل تسجيل الدخول مؤقتاً لمدة ${retryAfterSeconds} ثانية، وتتضاعف المدة مع كل محاولة خاطئة إضافية.`,
            lockedUntil: lockedUntil.toISOString(),
            retryAfterSeconds,
          },
          { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_CREDENTIALS",
          message: "بيانات تسجيل الدخول غير صحيحة. يرجى المحاولة مرة أخرى.",
          attemptsRemaining: failure.attemptsRemaining,
        },
        { status: 401 }
      );
    }

    // 3. Authoritative unified role & identity resolution (supports all 10 IAM roles)
    const roleKey: AnySindeanRoleKey = iamUser
      ? (iamUser.roleId as AnySindeanRoleKey)
      : roleKeyFromPrisma(user!.role as PrismaUserRole);
    const roleDef = resolveRoleDefinition(roleKey);
    const prismaRole = user
      ? (user.role as PrismaUserRole)
      : prismaRoleFromIamRole(roleKey);

    const resolvedUserId = user?.id ?? iamUser!.id;
    const resolvedEmail =
      iamUser?.email ?? user?.email ?? `${iamUser!.userId.toLowerCase()}@sindean.sa`;
    const resolvedFullName = iamUser?.fullName ?? user!.fullName;
    const resolvedOrg = user?.organization ?? roleDef.demoOrganization;

    // Always issue a unique revocable sessionId (backed by IamUserSession and/or AuthAuditLog revocation)
    const liveSessionId = `SES-LIVE-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

    // Successful authentication resets the per-account counter (the per-IP counter keeps
    // tracking password-spraying across many accounts and only decays with time).
    await clearThrottle([throttleKeys[0]!.key]);

    await prisma.$transaction(async (tx) => {
      if (user) {
        await tx.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: now,
          },
        });
      }

      if (iamUser && liveSessionId) {
        await tx.iamUser.update({
          where: { id: iamUser.id },
          data: {
            lastLoginAt: now,
            ...(authenticatedViaIamTemp && iamUser.status === "pending_activation"
              ? { status: "active", activatedAt: now }
              : {}),
          },
        });

        await tx.iamUserSession.create({
          data: {
            sessionId: liveSessionId,
            userRecordId: iamUser.id,
            userId: iamUser.userId,
            deviceLabelAr: summarizeDevice(userAgent),
            clientSummaryAr: "جلسة دخول إنتاجية موثّقة",
            ipHint: ipAddress.slice(0, 40),
            isSimulated: false,
            status: "active",
            createdAt: now,
            lastActivityAt: now,
            source: "LIVE",
          },
        });
      }

      await tx.authAuditLog.create({
        data: {
          userId: user?.id ?? null,
          identifier: normalized.normalized,
          eventType: "LOGIN_SUCCESS",
          ipAddress,
          userAgent,
        },
      });
    });

    const token = signPlatformSession(
      {
        userId: resolvedUserId,
        iamUserId: iamUser?.userId ?? null,
        sessionId: liveSessionId,
        email: resolvedEmail,
        fullName: resolvedFullName,
        organization: resolvedOrg,
        role: roleKey,
        prismaRole,
        isDemoSession: false,
        salesScopeId: iamUser?.salesScopeId ?? null,
        assignedStationCode: iamUser?.assignedStationCode ?? null,
        linkedDistributorId: iamUser?.linkedDistributorId ?? null,
        linkedCustomerId: iamUser?.linkedCustomerId ?? null,
        mustChangePassword: iamUser?.mustChangePassword ?? false,
      },
      parsed.data.remember
    );

    const response = NextResponse.json(
      {
        ok: true,
        user: {
          id: resolvedUserId,
          iamUserId: iamUser?.userId ?? null,
          email: resolvedEmail,
          fullName: resolvedFullName,
          organization: resolvedOrg,
          role: roleKey,
          roleTitle: roleDef.title,
          isDemoSession: false,
          mustChangePassword: iamUser?.mustChangePassword ?? false,
        },
        destination: {
          route: roleDef.targetRoute,
          screenCode: roleDef.screenCode,
          implemented: roleDef.routeImplemented,
          fallbackLiveRoute: roleDef.fallbackLiveRoute,
          fallbackLiveLabel: roleDef.fallbackLiveLabel,
        },
      },
      { status: 200 }
    );

    attachPlatformSessionCookie(response, token, parsed.data.remember, request);
    return response;
  } catch (err) {
    console.error("Login API error:", err);
    return NextResponse.json(
      { ok: false, error: "AUTH_SERVICE_ERROR" },
      { status: 500 }
    );
  }
}
