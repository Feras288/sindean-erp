import { NextResponse } from "next/server";
import type { DeliveryRoleKey } from "@/domain/delivery/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getDeliveryWorkspace } from "@/lib/db/delivery-service";

const VALID_ROLES = new Set<DeliveryRoleKey>([
  "delivery_coordinator",
  "factory_manager",
  "warehouse_officer",
  "driver",
  "finance_officer",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<DeliveryRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "delivery_coordinator",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getDeliveryWorkspace(auth.effectiveRole, {
      driverId: auth.actor.driverId,
      actorName: auth.actor.fullName,
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/delivery]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز إذن التسليم والشحن." },
      { status: 500 }
    );
  }
}
