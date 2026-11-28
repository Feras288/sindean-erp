import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getPortalWorkspace, PortalServiceError } from "@/lib/db/portal-service";

/**
 * GET /api/portal
 * Returns strictly account-scoped portal workspace for the active external user.
 * In strict production auth mode, role & userId are derived exclusively from the verified session.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext(request, {
      requestedRole: searchParams.get("role"),
      allowedRoles: ["distributor", "customer"],
      defaultRole: "distributor",
    });
    if (!auth.ok) return auth.response;

    const strictScope =
      auth.enforced ||
      Boolean(auth.actor.session && !auth.actor.session.isDemoSession);
    const effectiveRole = strictScope
      ? auth.effectiveRole
      : searchParams.get("role");
    const effectiveUserId = strictScope
      ? (auth.actor.iamUserId ?? auth.actor.userId)
      : searchParams.get("userId");
    const orderId = searchParams.get("orderId");

    const workspace = await getPortalWorkspace({
      role: effectiveRole,
      userId: effectiveUserId,
      requestedOrderId: orderId,
      enforced: strictScope,
      sessionActor: auth.actor.session
        ? {
            userId: auth.actor.userId,
            iamUserId: auth.actor.iamUserId,
            fullName: auth.actor.fullName,
            email: auth.actor.session.email,
            role: auth.actor.session.role,
            linkedDistributorId: auth.actor.linkedDistributorId,
            linkedCustomerId: auth.actor.linkedCustomerId,
          }
        : null,
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    if (err instanceof PortalServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code, meta: err.meta },
        { status: err.statusCode }
      );
    }
    console.error("[GET /api/portal]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات بوابة الموزع والعميل." },
      { status: 500 }
    );
  }
}
