import { NextResponse } from "next/server";
import { IAM_ROLE_ORDER } from "@/domain/users/config";
import type { IamRoleKey } from "@/domain/users/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeIamUsersAction,
  IamUsersServiceError,
  type IamUsersActionPayload,
} from "@/lib/db/users-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<IamRoleKey>(IAM_ROLE_ORDER);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as IamUsersActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء إدارة المستخدمين غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<IamRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeIamUsersAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof IamUsersServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/users/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ إجراء إدارة المستخدمين." },
      { status: 500 }
    );
  }
}
