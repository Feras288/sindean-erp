import { NextResponse } from "next/server";
import {
  resolveStationCode,
  STATION_TERMINAL_ROLES,
} from "@/domain/station/config";
import type { StationTerminalRoleKey } from "@/domain/station/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getStationWorkspace } from "@/lib/db/station-service";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<StationTerminalRoleKey>(
  Object.keys(STATION_TERMINAL_ROLES) as StationTerminalRoleKey[]
);

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const auth = await resolveApiAuthContext<StationTerminalRoleKey>(request, {
      requestedRole: url.searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "station_worker",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    // In enforced mode, bind station_worker strictly to their assigned IAM station if set
    const stationCode =
      auth.enforced &&
      auth.effectiveRole === "station_worker" &&
      auth.actor.assignedStationCode
        ? resolveStationCode(auth.actor.assignedStationCode)
        : resolveStationCode(url.searchParams.get("station"));

    const workspace = await getStationWorkspace({
      stationCode,
      role: auth.effectiveRole,
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("GET /api/station failed:", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات محطة التشغيل من الخادم." },
      { status: 500 }
    );
  }
}
