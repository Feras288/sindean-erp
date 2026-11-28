import { NextResponse } from "next/server";
import type { ApprovalRoleKey } from "@/domain/approval/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  ApprovalActionError,
  executeApprovalAction,
  type ApprovalActionPayload,
} from "@/lib/db/approval-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<ApprovalRoleKey>(["factory_manager", "coordinator"]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ApprovalActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json({ error: "طلب إجراء غير صالح." }, { status: 400 });
    }
    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<ApprovalRoleKey>(request, {
      requestedRole: "role" in body ? body.role : undefined,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const scopedBody = auth.enforced
      ? ({ ...body, role: auth.effectiveRole } as ApprovalActionPayload)
      : body;

    const result = await executeApprovalAction(scopedBody);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof ApprovalActionError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("POST /api/approval/actions error:", error);
    return NextResponse.json(
      { error: "تعذر تنفيذ قرار المراجعة أو الاعتماد." },
      { status: 500 }
    );
  }
}
