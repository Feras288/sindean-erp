import { NextResponse } from "next/server";
import { SETTINGS_ROLE_PERMISSIONS } from "@/domain/settings/config";
import type { SettingsRoleKey } from "@/domain/settings/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getSettingsWorkspace } from "@/lib/db/settings-service";

const VALID_ROLES = new Set<SettingsRoleKey>(
  Object.keys(SETTINGS_ROLE_PERMISSIONS) as SettingsRoleKey[]
);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<SettingsRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getSettingsWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/settings]", err);
    return NextResponse.json(
      { error: "تعذر تحميل إعدادات المصنع العامة والنظام." },
      { status: 500 }
    );
  }
}
