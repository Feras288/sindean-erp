import { NextResponse } from "next/server";
import type { ReportsRoleKey } from "@/domain/reports/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeReportsAction,
  ReportsServiceError,
  type ReportsActionPayload,
} from "@/lib/db/reports-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<ReportsRoleKey>([
  "factory_manager",
  "production_manager",
  "finance_officer",
  "warehouse_manager",
  "sales_rep",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ReportsActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء تحليلي غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<ReportsRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeReportsAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof ReportsServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/reports/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ الإجراء التحليلي." },
      { status: 500 }
    );
  }
}
