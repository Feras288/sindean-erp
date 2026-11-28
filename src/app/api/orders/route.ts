import { NextResponse } from "next/server";
import type { OrdersRoleKey } from "@/domain/orders/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  getOrdersWorkspaceSnapshot,
  importManagedOrderFromJson,
  OrdersDomainError,
} from "@/lib/db/orders-service";

export const dynamic = "force-dynamic";

const VALID_ROLES = new Set<OrdersRoleKey>([
  "factory_manager",
  "coordinator",
  "sales_rep",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<OrdersRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const repId = auth.enforced
      ? auth.actor.salesRepId
      : (searchParams.get("repId") ?? auth.actor.salesRepId);
    const orderId = searchParams.get("orderId");

    const snapshot = await getOrdersWorkspaceSnapshot({
      role: auth.effectiveRole,
      repId,
      requestedOrderCode: orderId,
    });
    return NextResponse.json(snapshot, { status: 200 });
  } catch (err) {
    console.error("[GET /api/orders]", err);
    return NextResponse.json(
      { error: "تعذر تحميل قائمة الطلبات من قاعدة البيانات." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      rawJson?: string;
      role?: OrdersRoleKey;
      repId?: string | null;
      replaceDuplicate?: boolean;
    };

    if (!body.rawJson) {
      return NextResponse.json(
        { error: "يرجى إرسال محتوى ملف JSON للاستيراد." },
        { status: 400 }
      );
    }

    const auth = await resolveApiAuthContext<OrdersRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await importManagedOrderFromJson({
      rawJson: body.rawJson,
      role: auth.effectiveRole,
      repId: auth.enforced ? auth.actor.salesRepId : body.repId,
      replaceDuplicate: Boolean(body.replaceDuplicate),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof OrdersDomainError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("[POST /api/orders]", err);
    return NextResponse.json(
      { error: "تعذر استيراد الطلب إلى قاعدة البيانات." },
      { status: 500 }
    );
  }
}
