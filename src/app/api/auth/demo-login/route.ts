import { NextResponse } from "next/server";
import { z } from "zod";
import {
  SINDEAN_ROLES,
  SINDEAN_ROLE_KEYS,
  type PrismaUserRole,
} from "@/domain/auth/roles";
import {
  attachPlatformSessionCookie,
  signPlatformSession,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { describeClientIpForAudit } from "@/lib/security/client-ip";
import { guardDemoOnlyEndpoint } from "@/lib/runtime/demo-guard";

const demoLoginSchema = z.object({
  role: z.enum(SINDEAN_ROLE_KEYS),
});

export async function POST(request: Request) {
  const demoBlocked = guardDemoOnlyEndpoint();
  if (demoBlocked) return demoBlocked;

  if (process.env.ENABLE_DEMO_ROLE_LOGIN === "false") {
    return NextResponse.json(
      { ok: false, error: "DEMO_LOGIN_DISABLED" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = demoLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "INVALID_ROLE" },
        { status: 400 }
      );
    }

    const roleDef = SINDEAN_ROLES[parsed.data.role];
    const [user, iamUser] = await Promise.all([
      prisma.user.findUnique({
        where: { email: roleDef.demoEmail },
      }),
      prisma.iamUser
        .findFirst({
          where: { email: { equals: roleDef.demoEmail, mode: "insensitive" } },
        })
        .catch(() => null),
    ]);

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "DEMO_USER_NOT_SEEDED" },
        { status: 404 }
      );
    }

    await prisma.authAuditLog.create({
      data: {
        userId: user.id,
        identifier: user.email,
        eventType: "DEMO_ROLE_LOGIN",
        ipAddress: describeClientIpForAudit(request),
        userAgent: request.headers.get("user-agent")?.slice(0, 240) ?? null,
      },
    });

    const token = signPlatformSession(
      {
        userId: user.id,
        iamUserId: iamUser?.userId ?? null,
        email: user.email,
        fullName: user.fullName,
        organization: user.organization,
        role: roleDef.key,
        prismaRole: user.role as PrismaUserRole,
        isDemoSession: true,
        salesScopeId: iamUser?.salesScopeId ?? null,
        assignedStationCode: iamUser?.assignedStationCode ?? null,
        linkedDistributorId: iamUser?.linkedDistributorId ?? null,
        linkedCustomerId: iamUser?.linkedCustomerId ?? null,
      },
      false
    );

    const response = NextResponse.json(
      {
        ok: true,
        user: {
          id: user.id,
          iamUserId: iamUser?.userId ?? null,
          email: user.email,
          fullName: user.fullName,
          organization: user.organization,
          role: roleDef.key,
          roleTitle: roleDef.title,
          isDemoSession: true,
        },
        destination: {
          route: `${roleDef.targetRoute}?role=${roleDef.key}&demo=1`,
          baseRoute: roleDef.targetRoute,
          screenCode: roleDef.screenCode,
          implemented: roleDef.routeImplemented,
          fallbackLiveRoute: roleDef.fallbackLiveRoute,
          fallbackLiveLabel: roleDef.fallbackLiveLabel,
        },
      },
      { status: 200 }
    );

    attachPlatformSessionCookie(response, token, false, request);
    return response;
  } catch (err) {
    console.error("Demo role login error:", err);
    return NextResponse.json(
      { ok: false, error: "DEMO_AUTH_ERROR" },
      { status: 500 }
    );
  }
}
