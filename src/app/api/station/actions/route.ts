import { NextResponse } from "next/server";
import {
  resolveStationCode,
  STATION_TERMINAL_ROLES,
} from "@/domain/station/config";
import type { StationTerminalRoleKey } from "@/domain/station/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeStationAction,
  StationServiceError,
  type StationActionPayload,
} from "@/lib/db/station-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<StationTerminalRoleKey>(
  Object.keys(STATION_TERMINAL_ROLES) as StationTerminalRoleKey[]
);

export async function POST(request: Request) {
  try {
    const raw = (await request.json()) as Partial<StationActionPayload>;
    if (!raw || typeof raw !== "object" || typeof raw.action !== "string") {
      return NextResponse.json(
        { error: "صيغة الطلب غير صالحة." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(raw.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<StationTerminalRoleKey>(request, {
      requestedRole: raw.role,
      validRoles: VALID_ROLES,
      defaultRole: "station_worker",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const payload = {
      ...raw,
      stationCode: resolveStationCode(raw.stationCode),
      role: auth.effectiveRole,
      ...(auth.enforced &&
      auth.effectiveRole === "station_worker" &&
      auth.actor.iamUserId
        ? { workerUserId: auth.actor.iamUserId }
        : {}),
    } as StationActionPayload;

    const result = await executeStationAction(payload);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof StationServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("POST /api/station/actions failed:", err);
    return NextResponse.json(
      { error: "تعذر تنفيذ الإجراء في محطة التشغيل حالياً." },
      { status: 500 }
    );
  }
}
