import { NextResponse } from "next/server";
import type { QualityRoleKey } from "@/domain/quality/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getQualityWorkspace } from "@/lib/db/quality-service";

const VALID_ROLES = new Set<QualityRoleKey>([
  "production_manager",
  "quality_inspector",
  "factory_manager",
  "station_worker",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<QualityRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getQualityWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/quality]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات فحص الجودة وإعادة العمل." },
      { status: 500 }
    );
  }
}
