import { NextResponse } from "next/server";
import type { WorkOrderRoleKey } from "@/domain/work-orders/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  createWorkOrder,
  getWorkOrdersSnapshot,
  WorkOrderDomainError,
  type CreateWorkOrderInput,
} from "@/lib/db/work-orders-service";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<WorkOrderRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "warehouse_officer",
  "station_worker",
  "quality_inspector",
]);

export async function GET(request: Request) {
  try {
    const auth = await resolveApiAuthContext<WorkOrderRoleKey>(request, {
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const snapshot = await getWorkOrdersSnapshot();
    return NextResponse.json(snapshot, { status: 200 });
  } catch (err) {
    console.error("[GET /api/work-orders]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات أوامر التشغيل من قاعدة البيانات." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<CreateWorkOrderInput>;

    if (!body.role || !body.commercialOrderCode || !Array.isArray(body.selectedDoorCodes)) {
      return NextResponse.json(
        { error: "البيانات الأساسية لإنشاء أمر التشغيل غير مكتملة." },
        { status: 400 }
      );
    }

    const auth = await resolveApiAuthContext<WorkOrderRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await createWorkOrder({
      role: auth.effectiveRole,
      commercialOrderCode: body.commercialOrderCode,
      selectedDoorCodes: body.selectedDoorCodes,
      priority: body.priority ?? "normal",
      plannedStartAt: body.plannedStartAt ?? new Date().toISOString(),
      plannedCompletionAt:
        body.plannedCompletionAt ??
        new Date(Date.now() + 4 * 86400 * 1000).toISOString(),
      initialStatus: body.initialStatus === "DRAFT" ? "DRAFT" : "PLANNED",
      splitIntoTwoBatches: Boolean(body.splitIntoTwoBatches),
      batch1Size: body.batch1Size,
      productionManagerName:
        auth.enforced && auth.actor.fullName
          ? auth.actor.fullName
          : body.productionManagerName,
      notes: body.notes,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof WorkOrderDomainError) {
      return NextResponse.json(
        { error: err.message, details: err.details ?? [] },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/work-orders]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء إنشاء أمر التشغيل." },
      { status: 500 }
    );
  }
}
