import { NextResponse } from "next/server";
import type { QualityRoleKey } from "@/domain/quality/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeQualityAction,
  QualityServiceError,
  type QualityActionPayload,
} from "@/lib/db/quality-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<QualityRoleKey>([
  "production_manager",
  "quality_inspector",
  "factory_manager",
  "station_worker",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as QualityActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء جودة غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<QualityRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeQualityAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof QualityServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/quality/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ إجراء الجودة." },
      { status: 500 }
    );
  }
}
