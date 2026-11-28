import { NextResponse } from "next/server";
import { resolveRoleDefinition } from "@/domain/auth/roles";
import { verifyLivePlatformSession } from "@/lib/auth/api-guard";
import {
  clearPlatformSessionCookie,
  getPlatformSessionFromRequest,
} from "@/lib/auth/session";

export async function GET(request: Request) {
  const rawSession = getPlatformSessionFromRequest(request);
  const session = await verifyLivePlatformSession(request);

  if (!session) {
    const response = NextResponse.json(
      { authenticated: false, user: null },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
    // Clear cookie cleanly if a previously valid cookie was revoked or user disabled
    if (rawSession) {
      clearPlatformSessionCookie(response, request);
    }
    return response;
  }

  const roleDef = resolveRoleDefinition(session.role);

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: session.userId,
        iamUserId: session.iamUserId ?? null,
        email: session.email,
        fullName: session.fullName,
        organization: session.organization,
        role: session.role,
        roleTitle: roleDef.title,
        isDemoSession: session.isDemoSession,
        salesScopeId: session.salesScopeId ?? null,
        assignedStationCode: session.assignedStationCode ?? null,
        linkedDistributorId: session.linkedDistributorId ?? null,
        linkedCustomerId: session.linkedCustomerId ?? null,
        mustChangePassword: session.mustChangePassword ?? false,
      },
      destination: {
        route: roleDef.targetRoute,
        screenCode: roleDef.screenCode,
        implemented: roleDef.routeImplemented,
        fallbackLiveRoute: roleDef.fallbackLiveRoute,
        fallbackLiveLabel: roleDef.fallbackLiveLabel,
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
