import { NextResponse } from "next/server";
import type { OrderDetailRoleKey } from "@/domain/order-detail/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeOrder360Action,
  Order360ActionError,
  type Order360ActionPayload,
} from "@/lib/db/order-detail-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<OrderDetailRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ orderCode: string }> }
) {
  try {
    const { orderCode } = await context.params;
    const body = (await request.json()) as Order360ActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json({ error: "طلب إجراء غير صالح." }, { status: 400 });
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<OrderDetailRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeOrder360Action(orderCode, {
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof Order360ActionError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("POST /api/orders/[orderCode]/actions error:", error);
    return NextResponse.json(
      { error: "تعذر تنفيذ الإجراء على الطلب." },
      { status: 500 }
    );
  }
}
