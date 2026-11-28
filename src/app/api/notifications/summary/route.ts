import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getNotificationsHeaderSummary } from "@/lib/db/notifications-service";

export const dynamic = "force-dynamic";

const ROLE_ALIAS_TO_IAM: Record<string, string> = {
  factory_manager: "factory_manager",
  admin: "factory_manager",
  system_admin: "factory_manager",
  operations_manager: "production_manager",
  production_manager: "production_manager",
  coordinator: "coordinator",
  order_coordinator: "coordinator",
  sales_rep: "sales_rep",
  sales: "sales_rep",
  finance_officer: "finance_officer",
  finance: "finance_officer",
  accountant: "finance_officer",
  warehouse_keeper: "warehouse_keeper",
  warehouse: "warehouse_keeper",
  inventory_manager: "warehouse_keeper",
  quality_inspector: "quality_inspector",
  quality: "quality_inspector",
  station_worker: "station_worker",
  worker: "station_worker",
  distributor: "distributor",
  customer: "customer",
};

function normalizeScopeRole(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  return ROLE_ALIAS_TO_IAM[key] ?? null;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext(request, {
      requestedRole: searchParams.get("role"),
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const session = auth.actor.session;
    const requestedRole = normalizeScopeRole(searchParams.get("role"));
    const sessionRole = normalizeScopeRole(session?.role);

    // In enforced auth mode or for external authenticated users, NEVER allow escalating via ?role=
    const isExternalSession =
      sessionRole === "distributor" || sessionRole === "customer";
    const effectiveRole =
      auth.enforced || isExternalSession
        ? (sessionRole ?? "customer")
        : (requestedRole ?? sessionRole ?? "factory_manager");

    const limitParam = Number(searchParams.get("limit") ?? "8");
    const limit = Number.isFinite(limitParam) ? limitParam : 8;

    const summary = await getNotificationsHeaderSummary(
      effectiveRole,
      null,
      limit
    );

    return NextResponse.json(
      {
        ...summary,
        authenticated: Boolean(session),
        sessionRole: session?.role ?? null,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    console.error("[GET /api/notifications/summary]", err);
    return NextResponse.json(
      { error: "تعذر تحميل ملخص الإشعارات الحية." },
      { status: 500 }
    );
  }
}
