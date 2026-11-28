import { NextResponse } from "next/server";
import type { InventoryRoleKey } from "@/domain/inventory/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getInventoryWorkspace } from "@/lib/db/inventory-service";

const VALID_ROLES = new Set<InventoryRoleKey>([
  "factory_manager",
  "warehouse_manager",
  "production_manager",
  "coordinator",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<InventoryRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "warehouse_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getInventoryWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/inventory]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات إدارة المخزون والمواد." },
      { status: 500 }
    );
  }
}
