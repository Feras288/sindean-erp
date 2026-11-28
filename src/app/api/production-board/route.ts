import { NextResponse } from "next/server";
import { PRODUCTION_BOARD_ROLES } from "@/domain/production-board/config";
import type { ProductionBoardRoleKey } from "@/domain/production-board/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getProductionBoardWorkspace } from "@/lib/db/production-board-service";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<ProductionBoardRoleKey>(
  Object.keys(PRODUCTION_BOARD_ROLES) as ProductionBoardRoleKey[]
);

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const auth = await resolveApiAuthContext<ProductionBoardRoleKey>(request, {
      requestedRole: url.searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getProductionBoardWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("GET /api/production-board failed:", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات لوحة الإنتاج من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
