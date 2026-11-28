import { NextResponse } from "next/server";
import type { ApprovalRoleKey } from "@/domain/approval/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getApprovalWorkspace } from "@/lib/db/approval-service";

const VALID_ROLES = new Set<ApprovalRoleKey>(["factory_manager", "coordinator"]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<ApprovalRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const data = await getApprovalWorkspace(auth.effectiveRole);
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error("GET /api/approval error:", error);
    return NextResponse.json(
      { error: "تعذر تحميل مساحة المراجعة والاعتماد من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
