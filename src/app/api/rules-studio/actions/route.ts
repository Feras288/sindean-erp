import { NextResponse } from "next/server";
import type { RulesStudioRoleKey } from "@/domain/rules-studio/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeRulesStudioAction,
  RulesStudioServiceError,
  type RulesStudioActionPayload,
} from "@/lib/db/rules-studio-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<RulesStudioRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "station_worker",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RulesStudioActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء القواعد غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<RulesStudioRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeRulesStudioAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof RulesStudioServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/rules-studio/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ إجراء القواعد والمحطات." },
      { status: 500 }
    );
  }
}
