import { NextResponse } from "next/server";
import { extractSessionFromRequest } from "@/lib/auth/mes-session";
import { listMesDashboardData } from "@/lib/db/mes-repository";

export async function GET(request: Request) {
  const session = extractSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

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
