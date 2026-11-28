import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeNotificationsAction,
  NotificationsServiceError,
  type NotificationsActionPayload,
} from "@/lib/db/notifications-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as NotificationsActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء مركز الإشعارات غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext(request, {
      requestedRole: "role" in body ? body.role : undefined,
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const scopedBody: NotificationsActionPayload = auth.enforced
      ? ({
          ...body,
          role: auth.effectiveRole,
          userId: auth.actor.iamUserId ?? auth.actor.userId ?? undefined,
        } as NotificationsActionPayload)
      : body;

    const result = await executeNotificationsAction(scopedBody);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof NotificationsServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/notifications/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ الإجراء في مركز الإشعارات." },
      { status: 500 }
    );
  }
}
