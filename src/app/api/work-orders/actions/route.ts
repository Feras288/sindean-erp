import { NextResponse } from "next/server";
import type { WorkOrderRoleKey } from "@/domain/work-orders/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeWorkOrderAction,
  WorkOrderDomainError,
  type WorkOrderActionPayload,
} from "@/lib/db/work-orders-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<WorkOrderRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "warehouse_officer",
  "station_worker",
  "quality_inspector",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as WorkOrderActionPayload;
    if (!body || !body.action || !body.role) {
      return NextResponse.json(
        { error: "بيانات الإجراء أو الدور غير مكتملة." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<WorkOrderRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeWorkOrderAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof WorkOrderDomainError) {
      return NextResponse.json(
        { error: err.message, details: err.details ?? [] },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/work-orders/actions]", err);
    return NextResponse.json(
      { error: "تعذر تنفيذ إجراء أمر التشغيل على قاعدة البيانات." },
      { status: 500 }
    );
  }
}
