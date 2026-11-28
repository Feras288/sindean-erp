import { NextResponse } from "next/server";
import type { DelaysRoleKey } from "@/domain/delays/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getDelaysWorkspace } from "@/lib/db/delays-service";

const VALID_ROLES = new Set<DelaysRoleKey>([
  "production_manager",
  "factory_manager",
  "station_worker",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<DelaysRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "production_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getDelaysWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/delays]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز المتأخرات والركود التشغيلي." },
      { status: 500 }
    );
  }
}
