import { NextResponse } from "next/server";
import type { PaymentsRoleKey } from "@/domain/payments/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getPaymentsWorkspace } from "@/lib/db/payments-service";

const VALID_ROLES = new Set<PaymentsRoleKey>([
  "finance_officer",
  "factory_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<PaymentsRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "finance_officer",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getPaymentsWorkspace(auth.effectiveRole, {
      salesRepId: auth.actor.salesRepId,
      actorName: auth.actor.fullName,
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/payments]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز المدفوعات والتحصيلات." },
      { status: 500 }
    );
  }
}
