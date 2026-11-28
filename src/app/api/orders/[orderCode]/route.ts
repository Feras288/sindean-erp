import { NextResponse } from "next/server";
import type { OrderDetailRoleKey } from "@/domain/order-detail/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getOrder360Detail } from "@/lib/db/order-detail-service";

const VALID_ROLES = new Set<OrderDetailRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ orderCode: string }> }
) {
  try {
    const { orderCode } = await context.params;
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<OrderDetailRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await getOrder360Detail({
      orderCode,
      role: auth.effectiveRole,
      salesRepId: auth.actor.salesRepId,
      actorName: auth.actor.fullName,
    });
    if (result.notFound) {
      return NextResponse.json(
        { error: `الطلب ${orderCode} غير موجود في النظام.`, ...result },
        { status: 404 }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("GET /api/orders/[orderCode] error:", error);
    return NextResponse.json(
      { error: "تعذر تحميل تفاصيل الطلب من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
