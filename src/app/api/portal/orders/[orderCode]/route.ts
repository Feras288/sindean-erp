import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getScopedPortalOrder, PortalServiceError } from "@/lib/db/portal-service";

/**
 * GET /api/portal/orders/[orderCode]
 * Strictly enforces server-side account scope — returns 403 if the order belongs
 * to another distributor or customer (Scenario 22 Privacy Guard).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ orderCode: string }> }
) {
  try {
    const { orderCode } = await context.params;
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
    const role = strictScope ? auth.effectiveRole : searchParams.get("role");
    const userId = strictScope
      ? (auth.actor.iamUserId ?? auth.actor.userId)
      : searchParams.get("userId");

    const order = await getScopedPortalOrder({
      role,
      userId,
      orderCode,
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
    return NextResponse.json({ order }, { status: 200 });
  } catch (err) {
    if (err instanceof PortalServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("[GET /api/portal/orders/[orderCode]]", err);
    return NextResponse.json(
      { error: "تعذر تحميل تفاصيل الطلب." },
      { status: 500 }
    );
  }
}
