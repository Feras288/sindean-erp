import { NextResponse } from "next/server";
import { WORKFLOW_ROLE_PERMISSIONS } from "@/domain/workflow/config";
import type { WorkflowRoleKey } from "@/domain/workflow/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeWorkflowAction,
  WorkflowServiceError,
  type WorkflowActionPayload,
} from "@/lib/db/workflow-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<WorkflowRoleKey>(
  Object.keys(WORKFLOW_ROLE_PERMISSIONS) as WorkflowRoleKey[]
);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as WorkflowActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء سير عمل غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<WorkflowRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeWorkflowAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof WorkflowServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/workflow/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء معالجة إجراء سير العمل." },
      { status: 500 }
    );
  }
}
