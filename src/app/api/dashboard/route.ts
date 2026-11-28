import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getExecutiveDashboardSnapshot } from "@/lib/db/dashboard-service";

export async function GET(request: Request) {
  try {
    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
        "finance_officer",
        "warehouse_officer",
        "quality_inspector",
      ],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const session = auth.actor.session;
    const snapshot = await getExecutiveDashboardSnapshot(session?.userId);

    return NextResponse.json(
      {
        ok: true,
        viewer: session
          ? {
              userId: session.userId,
              fullName: session.fullName,
              role: session.role,
              isDemoSession: session.isDemoSession,
            }
          : {
              userId: null,
              fullName: "م. عبدالكريم السديري",
              role: "factory_manager",
              isDemoSession: true,
            },
        snapshot,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("Dashboard GET error:", err);
    return NextResponse.json(
      { ok: false, error: "DASHBOARD_LOAD_ERROR" },
      { status: 500 }
    );
  }
}
