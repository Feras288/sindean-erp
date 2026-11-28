import { NextResponse } from "next/server";
import type { ReportsRoleKey } from "@/domain/reports/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getReportsWorkspace } from "@/lib/db/reports-service";

const VALID_ROLES = new Set<ReportsRoleKey>([
  "factory_manager",
  "production_manager",
  "finance_officer",
  "warehouse_manager",
  "sales_rep",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<ReportsRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getReportsWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/reports]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز التقارير والتحليلات." },
      { status: 500 }
    );
  }
}
