import { NextResponse } from "next/server";
import type { RevisionRoleKey } from "@/domain/revisions/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeRevisionAction,
  RevisionActionError,
  type RevisionActionPayload,
} from "@/lib/db/revisions-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<RevisionRoleKey>([
  "coordinator",
  "production_manager",
  "factory_manager",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RevisionActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json({ error: "إجراء مراجعة غير صالح." }, { status: 400 });
    }
    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<RevisionRoleKey>(request, {
      requestedRole: "role" in body ? body.role : undefined,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const scopedBody = auth.enforced
      ? ({ ...body, role: auth.effectiveRole } as RevisionActionPayload)
      : body;

    const result = await executeRevisionAction(scopedBody);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof RevisionActionError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("POST /api/revisions/actions error:", error);
    return NextResponse.json(
      { error: "تعذر تنفيذ إجراء المراجعة الهندسية." },
      { status: 500 }
    );
  }
}
