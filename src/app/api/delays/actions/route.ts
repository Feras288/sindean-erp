import { NextResponse } from "next/server";
import type { DelaysRoleKey } from "@/domain/delays/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  DelaysServiceError,
  executeDelaysAction,
  type DelaysActionPayload,
} from "@/lib/db/delays-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<DelaysRoleKey>([
  "production_manager",
  "factory_manager",
  "station_worker",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as DelaysActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء غير صالح لمركز المتأخرات والركود." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<DelaysRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeDelaysAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof DelaysServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/delays/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ إجراء المتابعة." },
      { status: 500 }
    );
  }
}
