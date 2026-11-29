import { NextResponse } from "next/server";
import type { CpqRoleContext } from "@/domain/cpq/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { resolveCommercialDataScope } from "@/lib/auth/data-scope";
import { getOrderReviewBootstrap } from "@/lib/db/order-review-service";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<CpqRoleContext>([
  "distributor",
  "sales_rep",
  "coordinator",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const draftCode = searchParams.get("draft") ?? undefined;
    const auth = await resolveApiAuthContext<string>(request, {
      requestedRole: searchParams.get("role"),
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
        "distributor",
        "customer",
      ],
      defaultRole: "distributor",
    });
    if (!auth.ok) return auth.response;

    const mappedRole: CpqRoleContext = VALID_ROLES.has(
      auth.effectiveRole as CpqRoleContext
    )
      ? (auth.effectiveRole as CpqRoleContext)
      : auth.effectiveRole === "customer"
        ? "distributor"
        : "coordinator";

    const payload = await getOrderReviewBootstrap({
      draftCode,
      role: mappedRole,
      scope: resolveCommercialDataScope(auth.actor),
    });
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    console.error("[GET /api/order-review]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مراجعة الطلب من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
