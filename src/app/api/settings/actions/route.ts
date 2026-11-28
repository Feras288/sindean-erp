import { NextResponse } from "next/server";
import { SETTINGS_ROLE_PERMISSIONS } from "@/domain/settings/config";
import type { SettingsRoleKey } from "@/domain/settings/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeSettingsAction,
  SettingsServiceError,
  type SettingsActionPayload,
} from "@/lib/db/settings-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<SettingsRoleKey>(
  Object.keys(SETTINGS_ROLE_PERMISSIONS) as SettingsRoleKey[]
);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as SettingsActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب تعديل إعدادات غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<SettingsRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeSettingsAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof SettingsServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/settings/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء حفظ إعدادات المصنع." },
      { status: 500 }
    );
  }
}
