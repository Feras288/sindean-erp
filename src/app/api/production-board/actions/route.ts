import { NextResponse } from "next/server";
import { PRODUCTION_BOARD_ROLES } from "@/domain/production-board/config";
import type { ProductionBoardRoleKey } from "@/domain/production-board/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeProductionBoardAction,
  ProductionBoardError,
  type ProductionBoardActionPayload,
} from "@/lib/db/production-board-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<ProductionBoardRoleKey>(
  Object.keys(PRODUCTION_BOARD_ROLES) as ProductionBoardRoleKey[]
);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ProductionBoardActionPayload;
    if (!body || typeof body !== "object" || typeof body.action !== "string") {
      return NextResponse.json(
        { error: "صيغة الطلب غير صالحة." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<ProductionBoardRoleKey>(request, {
      requestedRole: "role" in body ? body.role : undefined,
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const scopedBody = auth.enforced
      ? ({ ...body, role: auth.effectiveRole } as ProductionBoardActionPayload)
      : body;

    const result = await executeProductionBoardAction(scopedBody);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof ProductionBoardError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("POST /api/production-board/actions failed:", err);
    return NextResponse.json(
      { error: "تعذر تنفيذ الإجراء التشغيلي على لوحة الإنتاج." },
      { status: 500 }
    );
  }
}
