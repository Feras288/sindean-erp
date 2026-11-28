import { NextRequest, NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  isExternalActor,
  resolveCommercialDataScope,
} from "@/lib/auth/data-scope";
import { getConfiguratorBootstrap } from "@/lib/db/configurator-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveApiAuthContext(request, {
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
        "distributor",
        "customer",
      ],
      defaultRole: "coordinator",
    });
    if (!auth.ok) return auth.response;

    const draftCode = request.nextUrl.searchParams.get("draft") ?? undefined;
    const payload = await getConfiguratorBootstrap(
      draftCode,
      resolveCommercialDataScope(auth.actor)
    );
    const isExternal = isExternalActor(auth.actor);
    return NextResponse.json(
      isExternal ? { ...payload, customers: [] } : payload,
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/configurator/bootstrap failed:", error);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات معالج التكوين من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
