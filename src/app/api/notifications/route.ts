import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getNotificationsWorkspace } from "@/lib/db/notifications-service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext(request, {
      requestedRole: searchParams.get("role"),
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const role = auth.enforced ? auth.effectiveRole : searchParams.get("role");
    const userId = auth.enforced
      ? (auth.actor.iamUserId ?? auth.actor.userId)
      : searchParams.get("userId");

    const workspace = await getNotificationsWorkspace(role, userId);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/notifications]", err);
    return NextResponse.json(
      { error: "تعذر تحميل مركز الإشعارات وقوالب واتساب." },
      { status: 500 }
    );
  }
}
