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
  runDummyPasswordCheck,
  verifyPassword,
} from "@/lib/auth/password";
import {
  attachPlatformSessionCookie,
  signPlatformSession,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";

const MAX_CONSECUTIVE_FAILURES = 5;
const LOCKOUT_DURATION_MS = 30_000; // 30 seconds server-enforced lockout

const loginPayloadSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "يرجى إدخال رقم الجوال أو البريد الإلكتروني")
    .max(160),
  password: z.string().min(1, "يرجى إدخال كلمة المرور").max(128),
  remember: z.boolean().optional().default(false),
});

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "local";
  return request.headers.get("x-real-ip") ?? "local";
}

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

    const ipAddress = getClientIp(request);
    const userAgent = request.headers.get("user-agent")?.slice(0, 240) ?? null;
    const throttleKey = `${normalized.normalized}::${ipAddress}`;
    const now = new Date();

    // 1. Check server-enforced PostgreSQL lockout before password verification
    const existingThrottle = await prisma.loginThrottle.findUnique({
      where: { key: throttleKey },
    });

    if (
      existingThrottle?.lockedUntil &&
      existingThrottle.lockedUntil.getTime() > now.getTime()
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(
          (existingThrottle.lockedUntil.getTime() - now.getTime()) / 1000
        )
      );
      return NextResponse.json(
        {
          ok: false,
          error: "ACCOUNT_LOCKED",
          message:
            "تم قفل محاولات الدخول مؤقتاً بسبب تكرار المحاولات غير الصحيحة.",
          lockedUntil: existingThrottle.lockedUntil.toISOString(),
          retryAfterSeconds,
        },
        { status: 429 }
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
        if (verifyPassword(parsed.data.password, iamUser.tempPasswordHash)) {
          passwordValid = true;
          authenticatedViaIamTemp = true;
        }
      }
      if (!passwordValid && user) {
        passwordValid = verifyPassword(parsed.data.password, user.passwordHash);
      }
      if (!passwordValid && !user && !iamUser?.tempPasswordHash) {
        runDummyPasswordCheck();
      }
    } else {
      // Constant-time guard to avoid leaking account existence or disabled status
      runDummyPasswordCheck();
    }

    if (!hasAccount || accountDisabled || !passwordValid) {
      const prevFailures =
        existingThrottle?.lockedUntil &&
        existingThrottle.lockedUntil.getTime() <= now.getTime()
          ? 0
          : (existingThrottle?.failedAttempts ?? 0);
      const nextFailures = prevFailures + 1;
      const shouldLock = nextFailures >= MAX_CONSECUTIVE_FAILURES;
      const lockedUntil = shouldLock
        ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
        : null;

      await prisma.$transaction([
        prisma.loginThrottle.upsert({
          where: { key: throttleKey },
          create: {
            key: throttleKey,
            failedAttempts: nextFailures,
            lockedUntil,
          },
          update: {
            failedAttempts: nextFailures,
            lockedUntil,
          },
        }),
        prisma.authAuditLog.create({
          data: {
            userId: user?.id ?? null,
            identifier: normalized.normalized,
            eventType: shouldLock
              ? "LOCKOUT_TRIGGERED"
              : accountDisabled
                ? "LOGIN_DENIED_DISABLED"
                : "LOGIN_FAILED",
            ipAddress,
            userAgent,
          },
        }),
      ]);

      if (shouldLock && lockedUntil) {
        return NextResponse.json(
          {
            ok: false,
            error: "ACCOUNT_LOCKED",
            message:
              "تم تجاوز الحد المسموح (5 محاولات فاشلة). تم قفل تسجيل الدخول مؤقتاً لمدة 30 ثانية.",
            lockedUntil: lockedUntil.toISOString(),
            retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
          },
          { status: 429 }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_CREDENTIALS",
          message: "بيانات تسجيل الدخول غير صحيحة. يرجى المحاولة مرة أخرى.",
          attemptsRemaining: Math.max(0, MAX_CONSECUTIVE_FAILURES - nextFailures),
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

    await prisma.$transaction(async (tx) => {
      await tx.loginThrottle.deleteMany({ where: { key: throttleKey } });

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
