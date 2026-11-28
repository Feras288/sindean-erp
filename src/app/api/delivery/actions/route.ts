import { NextResponse } from "next/server";
import type { DeliveryRoleKey } from "@/domain/delivery/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  DeliveryServiceError,
  executeDeliveryAction,
  type DeliveryActionPayload,
} from "@/lib/db/delivery-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<DeliveryRoleKey>([
  "delivery_coordinator",
  "factory_manager",
  "warehouse_officer",
  "driver",
  "finance_officer",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as DeliveryActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء تسليم غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<DeliveryRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "delivery_coordinator",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeDeliveryAction(
      { ...body, role: auth.effectiveRole },
      {
        driverId: auth.actor.driverId,
        actorName: auth.actor.fullName,
      }
    );
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof DeliveryServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/delivery/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ إجراء التسليم والشحن." },
      { status: 500 }
    );
  }
}
