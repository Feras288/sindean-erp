import { NextResponse } from "next/server";
import type { CatalogStation5Code } from "@/domain/catalog-studio/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  checkStationWorkerAccessFromDb,
  IamUsersServiceError,
} from "@/lib/db/users-service";

const VALID_STATIONS = new Set<CatalogStation5Code>([
  "CLADDING",
  "CUTTING",
  "AUTO_LINE",
  "FRAMES",
  "PACKAGING",
]);

export async function GET(request: Request) {
  try {
    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "station_worker",
        "quality_inspector",
      ],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(request.url);
    const workerUserId = (searchParams.get("userId") ?? "").trim();
    const rawStation = (searchParams.get("stationCode") ?? "")
      .trim()
      .toUpperCase() as CatalogStation5Code;

    if (!workerUserId || !VALID_STATIONS.has(rawStation)) {
      return NextResponse.json(
        {
          error:
            "يرجى تحديد معرف العامل ومحطة صالحة من المحطات الخمس (CLADDING, CUTTING, AUTO_LINE, FRAMES, PACKAGING).",
        },
        { status: 400 }
      );
    }

    const result = await checkStationWorkerAccessFromDb({
      workerUserId,
      targetStationCode: rawStation,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof IamUsersServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("[GET /api/users/station-check]", err);
    return NextResponse.json(
      { error: "تعذر فحص أهلية العامل للمحطة." },
      { status: 500 }
    );
  }
}
