import { NextResponse } from "next/server";
import type { RulesStudioRoleKey } from "@/domain/rules-studio/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getRulesStudioWorkspace } from "@/lib/db/rules-studio-service";

const VALID_ROLES = new Set<RulesStudioRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "station_worker",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<RulesStudioRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getRulesStudioWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/rules-studio]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات استوديو القواعد والمحطات." },
      { status: 500 }
    );
  }
}
