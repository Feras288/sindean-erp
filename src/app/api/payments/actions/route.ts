import { NextResponse } from "next/server";
import type { PaymentsRoleKey } from "@/domain/payments/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executePaymentsAction,
  PaymentsServiceError,
  type PaymentsActionPayload,
} from "@/lib/db/payments-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<PaymentsRoleKey>([
  "finance_officer",
  "factory_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PaymentsActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء مالي غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<PaymentsRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "finance_officer",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executePaymentsAction(
      { ...body, role: auth.effectiveRole },
      {
        salesRepId: auth.actor.salesRepId,
        actorName: auth.actor.fullName,
      }
    );
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof PaymentsServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/payments/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ العملية المالية." },
      { status: 500 }
    );
  }
}
