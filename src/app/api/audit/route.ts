import { NextResponse } from "next/server";
import { AUDIT_APPEND_ONLY_SERVER_ERROR_AR } from "@/domain/audit/config";
import type { AuditRoleKey } from "@/domain/audit/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getAuditWorkspace } from "@/lib/db/audit-service";

const VALID_ROLES = new Set<AuditRoleKey>([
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
    const auth = await resolveApiAuthContext<AuditRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    // P1: bounded, keyset-paginated window of the append-only ledger.
    const sinceParam = searchParams.get("since");
    const sinceIso =
      sinceParam && !Number.isNaN(Date.parse(sinceParam)) ? new Date(sinceParam).toISOString() : null;
    const limitParam = Number.parseInt(searchParams.get("limit") ?? "", 10);

    const workspace = await getAuditWorkspace(auth.effectiveRole, {
      sinceIso,
      beforeCursor: searchParams.get("before"),
      relatedOrderId: searchParams.get("orderId"),
      limit: Number.isFinite(limitParam) ? limitParam : undefined,
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/audit]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات سجل التدقيق المركزي." },
      { status: 500 }
    );
  }
}

export async function PUT() {
  return NextResponse.json(
    { error: AUDIT_APPEND_ONLY_SERVER_ERROR_AR, code: "APPEND_ONLY_VIOLATION" },
    { status: 403 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    { error: AUDIT_APPEND_ONLY_SERVER_ERROR_AR, code: "APPEND_ONLY_VIOLATION" },
    { status: 403 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: AUDIT_APPEND_ONLY_SERVER_ERROR_AR, code: "APPEND_ONLY_VIOLATION" },
    { status: 403 }
  );
}
