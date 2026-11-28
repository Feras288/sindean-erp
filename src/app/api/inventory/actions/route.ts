import { NextResponse } from "next/server";
import type { InventoryRoleKey } from "@/domain/inventory/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeInventoryAction,
  InventoryServiceError,
  type InventoryActionPayload,
} from "@/lib/db/inventory-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<InventoryRoleKey>([
  "factory_manager",
  "warehouse_manager",
  "production_manager",
  "coordinator",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as InventoryActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء مخزني غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<InventoryRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "warehouse_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeInventoryAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof InventoryServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/inventory/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ العملية المخزنية." },
      { status: 500 }
    );
  }
}
