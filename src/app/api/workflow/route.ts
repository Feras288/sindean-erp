import { NextResponse } from "next/server";
import { WORKFLOW_ROLE_PERMISSIONS } from "@/domain/workflow/config";
import type { WorkflowRoleKey } from "@/domain/workflow/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getWorkflowWorkspace } from "@/lib/db/workflow-service";

const VALID_ROLES = new Set<WorkflowRoleKey>(
  Object.keys(WORKFLOW_ROLE_PERMISSIONS) as WorkflowRoleKey[]
);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<WorkflowRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getWorkflowWorkspace(auth.effectiveRole, {
      focusOrderCode: searchParams.get("orderId"),
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/workflow]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز إدارة ومراقبة سير العمل." },
      { status: 500 }
    );
  }
}
