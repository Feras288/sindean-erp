import { NextResponse } from "next/server";
import { requireLegacyMesSession } from "@/lib/auth/legacy-mes-guard";
import { listMesDashboardData } from "@/lib/db/mes-repository";

export async function GET(request: Request) {
  // P0-6: disabled in locked-down production; shared-PIN session required otherwise.
  const guard = requireLegacyMesSession(request);
  if (!guard.ok) return guard.response;
  const session = guard.session;

  try {
    const data = await listMesDashboardData();
    return NextResponse.json(
      {
        ok: true,
        operatorName: session.operatorName,
        ...data,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("MES dashboard error:", err);
    return NextResponse.json(
      { ok: false, error: "MES_DASHBOARD_ERROR" },
      { status: 500 }
    );
  }
}
