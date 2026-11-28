import { NextResponse } from "next/server";
import { IAM_ROLE_ORDER } from "@/domain/users/config";
import type { IamRoleKey } from "@/domain/users/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getIamUsersWorkspace } from "@/lib/db/users-service";

const VALID_ROLES = new Set<IamRoleKey>(IAM_ROLE_ORDER);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<IamRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getIamUsersWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/users]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز المستخدمين والأدوار." },
      { status: 500 }
    );
  }
}
