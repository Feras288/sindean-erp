import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executePortalAction,
  PortalServiceError,
  type PortalActionPayload,
} from "@/lib/db/portal-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

/**
 * POST /api/portal/actions
 * Executes validated external portal mutations with strict server-side RBAC & account scoping.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PortalActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب غير مكتمل: يرجى تحديد نوع الإجراء المطلوب." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext(request, {
      requestedRole: "role" in body ? body.role : undefined,
      allowedRoles: ["distributor", "customer"],
      defaultRole: "distributor",
    });
    if (!auth.ok) return auth.response;

    const strictScope =
      auth.enforced ||
      Boolean(auth.actor.session && !auth.actor.session.isDemoSession);

    const scopedBody: PortalActionPayload = strictScope
      ? ({
          ...body,
          role: auth.effectiveRole,
          userId: auth.actor.iamUserId ?? auth.actor.userId ?? undefined,
        } as PortalActionPayload)
      : body;

    const result = await executePortalAction(scopedBody, {
      enforced: strictScope,
      sessionActor: auth.actor.session
        ? {
            userId: auth.actor.userId,
            iamUserId: auth.actor.iamUserId,
            fullName: auth.actor.fullName,
            email: auth.actor.session.email,
            role: auth.actor.session.role,
            linkedDistributorId: auth.actor.linkedDistributorId,
            linkedCustomerId: auth.actor.linkedCustomerId,
          }
        : null,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof PortalServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code, meta: err.meta },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/portal/actions]", err);
    return NextResponse.json(
      { error: "تعذر تنفيذ الإجراء المطلوب في البوابة." },
      { status: 500 }
    );
  }
}
