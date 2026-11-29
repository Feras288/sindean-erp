import { NextResponse } from "next/server";
import {
  clearPlatformSessionCookie,
  getPlatformSessionFromRequest,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { describeClientIpForAudit } from "@/lib/security/client-ip";

export async function POST(request: Request) {
  const session = getPlatformSessionFromRequest(request);
  if (session) {
    const now = new Date();
    const ops: Promise<unknown>[] = [
      prisma.authAuditLog
        .create({
          data: {
            userId: null,
            identifier: session.email,
            eventType: "LOGOUT",
            ipAddress: describeClientIpForAudit(request),
          },
        })
        .catch(() => {}),
    ];

    if (session.sessionId) {
      ops.push(
        prisma.iamUserSession
          .updateMany({
            where: { sessionId: session.sessionId, status: "active" },
            data: {
              status: "revoked",
              revokedAt: now,
              revokedBy: session.fullName,
              revocationReasonAr: "تسجيل خروج المستخدم من المنصة",
            },
          })
          .catch(() => {}),
        prisma.authAuditLog
          .create({
            data: {
              userId: null,
              identifier: session.sessionId,
              eventType: "SESSION_REVOKED",
              ipAddress: describeClientIpForAudit(request),
            },
          })
          .catch(() => {})
      );
    }

    await Promise.all(ops);
  }

  const response = NextResponse.json({ ok: true, authenticated: false });
  clearPlatformSessionCookie(response, request);
  return response;
}
